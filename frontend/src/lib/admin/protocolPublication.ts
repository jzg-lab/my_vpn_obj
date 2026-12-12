import type { components } from "$lib/api/openapi.generated";
import type { ResourceCatalog } from "./consoleResources";
import type { ResourceChange } from "../../admin/sections/nodes/resourcePreview";
import { resourceEndpoint, resourcePort, validResourceChange } from "./resourceIntent";

export type ProtocolOption = components["schemas"]["ProtocolOptionOut"];
export type ProtocolInput = {
  groupId: string;
  hostId: string;
  region: string;
  address: string;
  port: string;
  confirmed: boolean;
  expires: string;
};
export const protocolName = (option: ProtocolOption) =>
  option.protocol === "hy2" ? "HY2" : "VLESS";
export function englishRegion(value: string) {
  return /^[A-Za-z][A-Za-z .,'()-]{0,88}$/.test(value.trim());
}
export function protocolDraft(
  catalog: ResourceCatalog,
  option: ProtocolOption,
  input: ProtocolInput,
  now = Date.now()
): { change: ResourceChange | null; issues: string[] } {
  const issues = [...option.blockers];
  const group = input.groupId;
  if (!option.group_ids.includes(group)) issues.push("protocol_group_missing");
  const expiry = Date.parse(input.expires);
  const tls = option.security === "tls";
  if (tls && (!Number.isFinite(expiry) || expiry <= now)) issues.push("protocol_certificate");
  if (!input.confirmed) issues.push("protocol_confirm");
  const publication = {
    protocol: option.protocol,
    transport: option.transport,
    node_id: option.node_id,
    group_id: group,
    option_digest: option.option_digest,
    transport_confirmed: input.confirmed,
    certificate_expires_at:
      tls && Number.isFinite(expiry) ? new Date(expiry).toISOString().replace(".000Z", "Z") : null,
  };
  let change: ResourceChange | null = null;
  if (option.host_ids.length) {
    const host = catalog.hosts.find((item) => item.id === input.hostId);
    if (!host?.id || !option.host_ids.includes(host.id) || !host.group_ids || !host.group_mode)
      issues.push("protocol_choose_host");
    else {
      if (host.node_ids?.length !== 1 || host.node_ids[0] !== option.node_id)
        issues.push("protocol_shared_host");
      if (host.is_disabled !== false || host.is_hidden !== false) issues.push("protocol_hidden");
      const allow = host.group_mode === "ALLOW_ONLY";
      if (host.group_ids.includes(group) === allow) issues.push("protocol_already");
      const ids = allow ? [...host.group_ids, group] : host.group_ids.filter((id) => id !== group);
      change = {
        operation: "host_update",
        target_id: host.id,
        publication,
        patch: { group_mode: host.group_mode, group_ids: ids.sort() },
      };
    }
  } else {
    if (input.address && !resourceEndpoint(input.address.trim())) issues.push("protocol_address");
    if (input.port && (!/^[0-9]{1,5}$/.test(input.port) || !resourcePort(Number(input.port))))
      issues.push("protocol_port");
    if (!englishRegion(input.region)) issues.push("protocol_region_hint");
    const name = protocolName(option) + " - " + input.region.trim();
    if (catalog.hosts.some((host) => host.name.trim().toLowerCase() === name.toLowerCase()))
      issues.push("protocol_duplicate");
    change = {
      operation: "host_create",
      name,
      address: input.address.trim(),
      port: Number(input.port),
      profile_id: option.profile_id,
      inbound_id: option.inbound_id,
      node_ids: [option.node_id],
      group_ids: [group],
      group_mode: "ALLOW_ONLY",
      is_hidden: false,
      is_disabled: false,
      publication,
    };
  }
  return {
    change: issues.length || !validResourceChange(change) ? null : change,
    issues: [...new Set(issues)],
  };
}
