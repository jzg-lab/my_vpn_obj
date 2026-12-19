import { partnerSortColumns } from "$lib/admin/partnerProgramSort.js";
import { sortAdminRows } from "$lib/admin/tableSort.js";
import { stripRoutePrefix } from "$lib/webapp/routes.js";
import { partnerPreview } from "./partnerPreview.js";
import type {
  ApplicationRow,
  PartnerAuditRow,
  PartnerChartPoint,
  PartnerClientRow,
  PartnerCommissionRow,
  PartnerLedgerRow,
  PartnerRow,
  WithdrawalRow,
} from "$lib/admin/previewMock/partnerProgram.js";
import type { PartnerLinkRow } from "$lib/admin/partnerProgramApi.js";

export type PartnerAdminView =
  | "dashboard"
  | "partners"
  | "applications"
  | "withdrawals"
  | "partner_detail"
  | "application_detail"
  | "withdrawal_detail";
export type PartnerDialogKind = "" | "create" | "rate" | "balance" | "import" | "status" | "link";

export const emptyPartner: PartnerRow = {
  id: "",
  userId: 0,
  name: "",
  handle: "",
  avatarUrl: "",
  status: "closed",
  rate: 0,
  clients: 0,
  payments: 0,
  gross: 0,
  earned: 0,
  available: 0,
  activated: "",
};
export const emptyApplication: ApplicationRow = {
  id: "",
  userId: 0,
  user: "",
  handle: "",
  submitted: "",
  status: "canceled",
  messageKey: "",
};
export const emptyWithdrawal: WithdrawalRow = {
  id: "",
  partnerId: "",
  partner: "",
  handle: "",
  method: "bank_card",
  masked: "",
  amount: 0,
  status: "failed",
  requested: "",
  processedAt: "",
  noteKey: "",
};

export function initialPartnerAdminScenario(): string {
  if (!partnerPreview) return "";
  if (typeof window === "undefined") return "populated";
  return String(
    new URLSearchParams(window.location.search).get("partner_admin_scenario") || ""
  ).toLowerCase();
}

export function partnerAdminRouteState(routePrefix: string): {
  id: string;
  view: PartnerAdminView;
} {
  if (typeof window === "undefined") return { id: "", view: "dashboard" };
  const path = stripRoutePrefix(window.location.pathname, routePrefix);
  const detailMatch = path.match(
    /^\/admin\/partners\/(partner|applications|withdrawals)\/([^/]+)$/i
  );
  if (detailMatch) {
    const detailView: Record<string, PartnerAdminView> = {
      applications: "application_detail",
      partner: "partner_detail",
      withdrawals: "withdrawal_detail",
    };
    return {
      id: decodeURIComponent(detailMatch[2]),
      view: detailView[detailMatch[1].toLowerCase()] || "dashboard",
    };
  }
  const listMatch = path.match(/^\/admin\/partners\/(partners|applications|withdrawals)$/i);
  if (listMatch) return { id: "", view: listMatch[1].toLowerCase() as PartnerAdminView };
  const queryView = new URLSearchParams(window.location.search).get("partner_admin_view");
  if (queryView === "partners" || queryView === "applications" || queryView === "withdrawals")
    return { id: "", view: queryView };
  if (
    queryView === "partner_detail" ||
    queryView === "application_detail" ||
    queryView === "withdrawal_detail"
  )
    return { id: "", view: queryView };
  return { id: "", view: "dashboard" };
}

export function createPartnerAdminPreviewState(
  previewMode: boolean,
  emptyCharts: boolean,
  emptyLists: boolean
) {
  const data = previewMode ? partnerPreview : null;
  return {
    partners: data ? data.partners.map((item) => ({ ...item })) : ([] as PartnerRow[]),
    topPartners:
      data && !emptyLists
        ? sortAdminRows(data.partners, "earned_desc", partnerSortColumns).slice(0, 6)
        : ([] as PartnerRow[]),
    applications: data ? data.applications.map((item) => ({ ...item })) : ([] as ApplicationRow[]),
    withdrawals:
      data && !emptyLists ? data.withdrawals.map((item) => ({ ...item })) : ([] as WithdrawalRow[]),
    partnerLinks: data
      ? data.partnerLinks.map((item) => ({ ...item, id: item.id as PartnerLinkRow["id"] }))
      : ([] as PartnerLinkRow[]),
    partnerClients: data ? [...data.partnerClients] : ([] as PartnerClientRow[]),
    partnerCommissions: data ? [...data.partnerCommissions] : ([] as PartnerCommissionRow[]),
    partnerLedger: data ? [...data.partnerLedger] : ([] as PartnerLedgerRow[]),
    partnerAudit: data ? [...data.partnerAudit] : ([] as PartnerAuditRow[]),
    partnerRevenueDaily: data
      ? data.partnerRevenueDaily.map((item) => (emptyCharts ? { ...item, amount: 0 } : { ...item }))
      : ([] as PartnerChartPoint[]),
    partnerPayoutsDaily: data
      ? data.partnerPayoutsDaily.map((item) => (emptyCharts ? { ...item, amount: 0 } : { ...item }))
      : ([] as PartnerChartPoint[]),
  };
}
