<script lang="ts">
  import {
    ArrowLeft,
    UsersRound,
    Server,
    Megaphone,
    LifeBuoy,
    Settings,
    Plus,
    Check,
    ChevronRight,
    ChevronsUpDown,
    Globe2,
    Menu,
  } from "$components/ui/icons.js";
  import { onDestroy, onMount, setContext, tick, untrack } from "svelte";
  import { ADMIN_COMPOSITION, type AdminCompositionContext } from "./sections/compositionContext";
  import { MediaQuery } from "svelte/reactivity";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { Select } from "$components/ui/primitives.js";
  import { AdminBadge, AdminButton } from "$components/patterns/admin/index.js";
  import BrandMark from "$lib/webapp/BrandMark.svelte";
  import AdminHeaderActions from "./AdminHeaderActions.svelte";
  import AdminLazyModals from "./AdminLazyModals.svelte";
  import { getUsersStore, getAdminServiceModel } from "$lib/admin/context";
  import AdminSectionTabs from "./AdminSectionTabs.svelte";
  import ConfigAlertsBanner from "./ConfigAlertsBanner.svelte";
  import {
    dynamicComponent,
    loadDynamicComponent,
    type DynamicComponent,
  } from "./adminLazyComponents";
  import type { AdminSectionDescriptor } from "./sections/registry";
  import { ADMIN_SECTIONS } from "./sections/registry";
  import { adminExtensionRevision } from "./sections/extensionRegistry";
  import type { SettingsSavedPayload } from "$lib/admin/stores/settingsStore";
  import type { TranslationsSavedPayload } from "$lib/admin/stores/translationsStore";
  import type { AdminUser } from "$lib/admin/stores/usersStore";
  import type { UsersFilter, UsersRouteFilters } from "$lib/admin/usersRouteFilters";
  import type { AdminApi } from "./adminStores.js";
  import { lockPageScroll } from "$lib/webapp/scrollLock.js";
  import {
    focusFirstDialogControl,
    handleDialogFocusTrap,
  } from "$lib/components/dialogFocusTrap.js";

  type TranslateFn = (key: string, params?: Record<string, unknown>, fallback?: string) => string;
  type SettingsPath = string[];
  type LanguageOption = { value: string; label: string; flag?: string };
  type LanguageChangeMeta = { section: "admin"; adminSection: string };
  type SectionMeta = { title: string; subtitle: string };
  type NavGroup = {
    id: string;
    order: number;
    label: string;
    items: Array<AdminSectionDescriptor & { label: string }>;
  };
  type DateFormatter = (value: unknown) => string;
  type MoneyFormatter = (value: unknown, currency?: string | null) => string;
  type BadgeVariant = "success" | "danger" | "warning" | "muted";
  type SupportStoreBridge = { stats?: { total_unread_admin?: number | null } | null };
  type LogsStoreBridge = { logsTotal?: number | null };
  type AdsStoreBridge = { setCreateOpen: (open: boolean) => void };
  type DocumentsStoreBridge = { openCreateDocument: () => void };
  type PromosStoreBridge = { setCreateOpen: (open: boolean) => void };
  type TariffsStoreBridge = { openCreateTariff: () => void };
  type SettingsStoreBridge = {
    saveSettings: (callback: (payload: SettingsSavedPayload) => void | Promise<void>) => unknown;
  };
  type TranslationsStoreBridge = {
    saveTranslations: (
      callback: (payload: TranslationsSavedPayload) => void | Promise<void>
    ) => unknown;
  };
  type StatsStoreBridge = { triggerSync: () => unknown };

  let {
    api,
    active,
    activeSectionComponent,
    activeSectionLoading,
    availableFeatures,
    adsStore,
    appFaviconUrl,
    appFaviconUseCustom,
    appRepositoryUrl,
    appVersion,
    at,
    brand,
    brandTitle,
    currentLang,
    documentsStore,
    dirtyCount,
    fmtDate,
    fmtDateShort,
    fmtMoney,
    featureAvailable,
    featuresResolved,
    initialTicketId,
    languageBusy,
    languageOptions,
    logsStore,
    meta,
    NAV_GROUPS,
    onClose,
    onCloseUser,
    onExportPayments,
    onLanguageChange,
    onOpenPaymentUserCard,
    onOpenPaymentPromoCard,
    onOpenPartnerCard,
    onOpenPaymentCard,
    onOpenSettingsPath,
    onOpenUserCard,
    onOpenUsersFilter,
    onUsersFiltersChange,
    onSaveSettings,
    onSaveTranslations,
    onSetActive,
    onSettingsPathChange,
    openTelegramProfileLink,
    paymentStatusVariant,
    panelStatusBadge,
    promosStore,
    resolvedAvatarUrl,
    routePrefix,
    settingsPath,
    settingsSaving,
    settingsStore,
    sidebarOpen = $bindable(false),
    statsStore,
    supportStore,
    syncBusy,
    tariffsStore,
    translationsDirtyCount,
    translationsSaving,
    translationsStore,
    trafficLeftLabel,
    trafficOfLabel,
    trafficPercentValue,
    userDisplayName,
    userInitials,
    userSecondaryName,
    userTelegramProfileLink,
    userTelegramProfileLinkKind,
    warmSectionComponent,
    t,
  }: {
    api: AdminApi;
    active: string;
    activeSectionComponent: DynamicComponent | null;
    activeSectionLoading: boolean;
    availableFeatures: readonly string[];
    adsStore: AdsStoreBridge;
    appFaviconUrl: string;
    appFaviconUseCustom: boolean;
    appRepositoryUrl: string;
    appVersion: string;
    at: TranslateFn;
    brand: Record<string, unknown>;
    brandTitle: string;
    currentLang: string;
    documentsStore: DocumentsStoreBridge;
    dirtyCount: number;
    fmtDate: DateFormatter;
    fmtDateShort: DateFormatter;
    fmtMoney: MoneyFormatter;
    featureAvailable: boolean;
    featuresResolved: boolean;
    initialTicketId: number | null;
    languageBusy: boolean;
    languageOptions: LanguageOption[];
    logsStore: LogsStoreBridge;
    meta: SectionMeta;
    NAV_GROUPS: NavGroup[];
    onClose: () => void;
    onCloseUser: () => void;
    onExportPayments: () => void;
    onLanguageChange: (value: string, meta: LanguageChangeMeta) => void;
    onOpenPaymentUserCard: (userId: unknown) => void;
    onOpenPaymentPromoCard: (promoId: number) => void;
    onOpenPartnerCard: (partnerId: string) => void;
    onOpenPaymentCard: (paymentId: number) => void;
    onOpenSettingsPath: (path?: unknown) => void;
    onOpenUserCard: (userId: unknown) => void;
    onOpenUsersFilter: (filter: UsersFilter) => void;
    onUsersFiltersChange: (filters: UsersRouteFilters) => void;
    onSaveSettings: (payload: SettingsSavedPayload) => void | Promise<void>;
    onSaveTranslations: (payload: TranslationsSavedPayload) => void | Promise<void>;
    onSetActive: (id: string) => void;
    onSettingsPathChange: (path: SettingsPath) => void;
    openTelegramProfileLink: (url: string) => boolean;
    paymentStatusVariant: (status: unknown) => BadgeVariant;
    panelStatusBadge: (user: AdminUser | null | undefined) => {
      label: string;
      variant: BadgeVariant;
    };
    promosStore: PromosStoreBridge;
    resolvedAvatarUrl: (user: AdminUser | null | undefined) => string;
    routePrefix: string;
    settingsPath: SettingsPath;
    settingsSaving: boolean;
    settingsStore: SettingsStoreBridge;
    sidebarOpen: boolean;
    statsStore: StatsStoreBridge;
    supportStore: SupportStoreBridge;
    syncBusy: boolean;
    tariffsStore: TariffsStoreBridge;
    translationsDirtyCount: number;
    translationsSaving: boolean;
    translationsStore: TranslationsStoreBridge;
    trafficLeftLabel: (used: unknown, limit: unknown) => string;
    trafficOfLabel: (used: unknown, limit: unknown) => string;
    trafficPercentValue: (left: unknown, total: unknown) => number;
    userDisplayName: (user: AdminUser | null | undefined) => string;
    userInitials: (user: AdminUser | null | undefined) => string;
    userSecondaryName: (user: AdminUser | null | undefined) => string;
    userTelegramProfileLink: (user: AdminUser | null | undefined) => string;
    userTelegramProfileLinkKind: (user: AdminUser | null | undefined) => string;
    warmSectionComponent: (section: AdminSectionDescriptor) => void;
    t: TranslateFn;
  } = $props();

  const usersStore = getUsersStore();
  const serviceModel = getAdminServiceModel();
  const navigationId = $props.id();
  const customerArea = $derived(serviceModel.independent && ["users", "services"].includes(active));
  const resourceArea = $derived(
    serviceModel.independent &&
      ["nodes", "node-resources", "dedicated-exits", "service-plans"].includes(active)
  );
  const groups = $derived.by(() => {
    if (!serviceModel.independent) return NAV_GROUPS;
    const operations = NAV_GROUPS.some((g) => g.id === "operations");
    const marketing = NAV_GROUPS.find((g) => g.id === "marketing");
    return NAV_GROUPS.filter((g) => !operations || g.id !== "marketing").map((group) => ({
      ...group,
      label:
        group.id === "customers"
          ? at("console_people_services")
          : group.id === "nodes"
            ? at("console_inventory")
            : group.label,
      items:
        group.id === "operations" && marketing ? [...group.items, ...marketing.items] : group.items,
    }));
  });
  const groupIcons: Record<string, typeof UsersRound> = {
    customers: UsersRound,
    nodes: Server,
    operations: Megaphone,
    support: LifeBuoy,
    system: Settings,
  };
  let activating = $state(false);
  let trigger: HTMLButtonElement | undefined = $state();
  let collapsedGroups = $state<string[]>(
    untrack(() =>
      serviceModel.independent
        ? NAV_GROUPS.map((group) => group.id).filter((id) => id !== "overview")
        : []
    )
  );
  function toggleGroup(id: string, expanded: boolean) {
    collapsedGroups = expanded
      ? [...collapsedGroups, id]
      : collapsedGroups.filter((value) => value !== id);
  }
  $effect(() => {
    const section = active;
    // Only navigation reopens a group, not a toggle or a translated label update.
    untrack(() => {
      const group = groups.find((group) => group.items.some((item) => item.id === section));
      if (group && !customerArea) collapsedGroups = collapsedGroups.filter((id) => id !== group.id);
    });
  });
  let UserDetailPageComponent = $state<DynamicComponent | null>(null);
  $effect(() => {
    if (usersStore.openedUser) {
      loadDynamicComponent(
        UserDetailPageComponent,
        () => import("./sections/UserDetailPage.svelte"),
        (component) => (UserDetailPageComponent = component)
      );
    }
  });

  const compactQuery = new MediaQuery("max-width: 720px", false);
  const sidebarQuery = new MediaQuery("max-width: 1023px", false);
  const isCompact = $derived(compactQuery.current);
  const sidebarDrawerOpen = $derived(sidebarQuery.current && sidebarOpen);
  let sidebar = $state<HTMLElement | null>(null);
  let sidebarToggle = $state<HTMLButtonElement>();
  let sidebarWasOpen = false;
  let adminLanguageMenuOpen = $state(false);
  let adminLanguageClickGuard = $state(false);
  let adminLanguageClickGuardArmed = $state(false);
  let adminLanguageClickGuardTimer: ReturnType<typeof window.setTimeout> | null = null;
  let adminLanguageClickGuardArmTimer: ReturnType<typeof window.setTimeout> | null = null;
  const adminLanguageGuardActive = $derived(
    isCompact && (adminLanguageMenuOpen || adminLanguageClickGuard)
  );
  const currentLanguageOption = $derived(
    languageOptions.find((option) => option.value === currentLang) || languageOptions[0]
  );

  function sectionFade() {
    return { duration: prefersReducedMotion.current ? 0 : 200 };
  }

  function sidebarBackdropFade() {
    return { duration: prefersReducedMotion.current ? 0 : 180 };
  }

  function changeLanguage(value: string): void {
    adminLanguageMenuOpen = false;
    clearAdminLanguageClickGuard();
    onLanguageChange(value, { section: "admin", adminSection: active });
  }

  function clearAdminLanguageClickGuard(): void {
    if (adminLanguageClickGuardTimer) {
      window.clearTimeout(adminLanguageClickGuardTimer);
      adminLanguageClickGuardTimer = null;
    }
    if (adminLanguageClickGuardArmTimer) {
      window.clearTimeout(adminLanguageClickGuardArmTimer);
      adminLanguageClickGuardArmTimer = null;
    }
    adminLanguageClickGuard = false;
    adminLanguageClickGuardArmed = false;
  }

  function setAdminLanguageMenuOpen(open: boolean): void {
    adminLanguageMenuOpen = Boolean(open);
    clearAdminLanguageClickGuard();
    if (!isCompact) return;
    if (adminLanguageMenuOpen) {
      adminLanguageClickGuard = true;
      adminLanguageClickGuardArmTimer = window.setTimeout(() => {
        adminLanguageClickGuardArmed = true;
        adminLanguageClickGuardArmTimer = null;
      }, 220);
      return;
    }
    adminLanguageClickGuard = true;
    adminLanguageClickGuardArmed = false;
    adminLanguageClickGuardTimer = window.setTimeout(() => {
      adminLanguageClickGuard = false;
      adminLanguageClickGuardTimer = null;
    }, 260);
  }

  function closeAdminLanguageFromGuard(event: MouseEvent | PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (adminLanguageClickGuardArmed) setAdminLanguageMenuOpen(false);
  }

  $effect.pre(() => {
    const mobile = sidebarQuery.current;
    const open = sidebarDrawerOpen;
    // Capture focus before closing/resizing makes the sidebar inert.
    const returnFocus =
      mobile && !open && (sidebarWasOpen || sidebar?.contains(document.activeElement));
    sidebarWasOpen = open;
    if (!mobile) sidebarOpen = false;
    if (returnFocus) {
      void tick().then(() => {
        if (sidebarQuery.current && !sidebarOpen) sidebarToggle?.focus();
      });
    }
  });

  $effect(() => {
    if (!sidebarDrawerOpen) return;
    focusFirstDialogControl(() => (sidebarDrawerOpen ? sidebar : null));
    return lockPageScroll();
  });

  onDestroy(() => {
    clearAdminLanguageClickGuard();
    if (partnerAttentionTimer !== null) window.clearInterval(partnerAttentionTimer);
  });

  const partnerAttentionPreviewMode =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("partner_admin_scenario");
  let partnerAttentionCount = $state(0);
  let partnerAttentionTimer: number | null = null;

  async function refreshPartnerAttention(): Promise<void> {
    if (partnerAttentionPreviewMode) return;
    try {
      const response = (await api("/admin/partners/attention")) as Record<string, unknown>;
      partnerAttentionCount =
        Number(response.pending_applications || 0) + Number(response.open_withdrawals || 0);
    } catch {
      // The badge is advisory; the partner section still reports its own load errors.
    }
  }

  onMount(() => {
    if (partnerAttentionPreviewMode) {
      // Keep the large preview dataset out of the live admin's first download.
      void import("$lib/admin/previewMock/partnerProgram.js").then(
        ({ pendingApplicationCount, openWithdrawalCount }) => {
          partnerAttentionCount = pendingApplicationCount + openWithdrawalCount;
        }
      );
      return;
    }
    void refreshPartnerAttention();
    partnerAttentionTimer = window.setInterval(() => void refreshPartnerAttention(), 30_000);
  });
  const composition: AdminCompositionContext = {
    get at() {
      return at;
    },
    get currentLang() {
      return currentLang;
    },
    get routePrefix() {
      return routePrefix;
    },
    get availableFeatures() {
      return availableFeatures;
    },
    get featuresResolved() {
      return featuresResolved;
    },
    get featureAvailable() {
      return featureAvailable;
    },
    get onNavigateSection() {
      return onSetActive;
    },
    get onOpenUserCard() {
      return onOpenUserCard;
    },
    get context() {
      return { sectionId: active };
    },
  };
  setContext(ADMIN_COMPOSITION, composition);
  const runtimeSectionEntry = $derived.by(() => {
    void $adminExtensionRevision;
    return ADMIN_SECTIONS.find((section) => section.id === active)?.runtimeEntry || "";
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (sidebarDrawerOpen) handleDialogFocusTrap(event, sidebar, () => (sidebarOpen = false));
  }}
/>

<div
  class="admin-screen-wrap"
  class:service-theme={serviceModel.independent}
  class:is-sidebar-open={sidebarOpen}
  class:is-admin-language-open={adminLanguageGuardActive}
>
  {#if sidebarDrawerOpen}
    <button
      type="button"
      class="admin-sidebar-backdrop"
      tabindex="-1"
      aria-label={at("close_menu", {}, "Close menu")}
      in:fade={sidebarBackdropFade()}
      out:fade={sidebarBackdropFade()}
      onclick={() => (sidebarOpen = false)}
    ></button>
  {/if}
  {#if adminLanguageGuardActive}
    <button
      class="language-select-guard"
      class:language-select-guard--armed={adminLanguageClickGuardArmed}
      type="button"
      aria-label={t("wa_close", {}, at("close", {}, "Close"))}
      onpointerdown={closeAdminLanguageFromGuard}
      onclick={closeAdminLanguageFromGuard}
    ></button>
  {/if}
  <aside
    bind:this={sidebar}
    id={`${navigationId}-sidebar`}
    class="admin-sidebar"
    inert={sidebarQuery.current && !sidebarOpen}
    role={sidebarDrawerOpen ? "dialog" : undefined}
    aria-modal={sidebarDrawerOpen ? "true" : undefined}
    aria-label={at("sidebar_navigation", {}, "Admin navigation")}
  >
    <div class="admin-sidebar-brand">
      <BrandMark class="admin-brand-mark" {brand} independent={serviceModel.independent} />
      <div>
        <strong class="admin-brand-title">{brandTitle}</strong>
        <small
          >{serviceModel.independent
            ? at("console_control_center")
            : at("panel_title", {}, "Admin Panel")}</small
        >
      </div>
      <AdminButton
        variant="ghost"
        size="icon"
        onclick={onClose}
        aria-label={at("exit", {}, "Exit")}
      >
        <ArrowLeft size={16} />
      </AdminButton>
    </div>

    {#each groups as group (group.id)}
      {@const direct =
        serviceModel.independent && group.id === "overview" && group.items.length === 1}
      {@const current = group.items.some((item) => item.id === active)}
      {@const Icon = groupIcons[group.id]}
      {@const customerGroup =
        serviceModel.independent &&
        group.id === "customers" &&
        group.items.some((item) => item.id === "users")}
      {@const expanded = !collapsedGroups.includes(group.id)}
      {@const contentId = `${navigationId}-nav-${group.id}`}
      {#if !direct}
        <div class="nav-heading" class:current class:split={customerGroup}>
          {#if customerGroup}
            <AdminButton
              variant="ghost"
              class="nav-customers"
              data-admin-section="users"
              aria-current={customerArea ? "page" : undefined}
              onclick={() => onSetActive("users")}
            >
              <UsersRound size={18} /><span>{group.label}</span>
            </AdminButton>
          {/if}
          <AdminButton
            variant="ghost"
            size="sm"
            class="admin-sidebar-group-toggle"
            data-admin-nav-group={group.id}
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={expanded
              ? at("nav_group_collapse", { group: group.label }, "Collapse {group} group")
              : at("nav_group_expand", { group: group.label }, "Expand {group} group")}
            onclick={() => toggleGroup(group.id, expanded)}
          >
            {#if !customerGroup}
              {#if serviceModel.independent && Icon}<Icon size={18} aria-hidden="true" />{/if}
              <span>{group.label}</span>
              {#if serviceModel.independent && !expanded && group.id === "support" && supportStore.stats?.total_unread_admin}
                <AdminBadge variant="danger">{supportStore.stats.total_unread_admin}</AdminBadge>
              {:else if serviceModel.independent && !expanded && group.items.some((item) => item.id === "partners") && partnerAttentionCount}
                <AdminBadge variant="danger">{partnerAttentionCount}</AdminBadge>
              {/if}
            {/if}
            <ChevronRight
              size={14}
              class={expanded ? "nav-group-expanded" : ""}
              aria-hidden="true"
            />
          </AdminButton>
        </div>
      {/if}
      <nav
        id={contentId}
        class="admin-nav"
        class:direct
        aria-label={group.label}
        hidden={!direct && !expanded}
      >
        {#each group.items.filter((item) => !customerGroup || item.id !== "users") as item}
          {@const NavIcon = dynamicComponent(item.icon)}
          <button
            type="button"
            class="admin-nav-item"
            class:active={active === item.id}
            aria-current={active === item.id ? "page" : undefined}
            data-admin-section={item.id}
            onfocus={() => warmSectionComponent(item)}
            onpointerenter={() => warmSectionComponent(item)}
            onclick={() => onSetActive(item.id)}
          >
            <NavIcon size={16} />
            <span>{item.label}</span>
            <span>
              {#if item.id === "support" && supportStore.stats?.total_unread_admin}
                <AdminBadge variant="danger">
                  <span class="numeric-badge-value">{supportStore.stats.total_unread_admin}</span>
                </AdminBadge>
              {:else if item.id === "partners" && partnerAttentionCount}
                <AdminBadge variant="danger">
                  <span class="numeric-badge-value">{partnerAttentionCount}</span>
                </AdminBadge>
              {/if}
            </span>
          </button>
        {/each}
      </nav>
    {/each}

    <div class="admin-sidebar-footer">
      {#if languageOptions.length}
        <div class="admin-language-switch">
          <Globe2 size={16} />
          <Select.Root
            type="single"
            bind:open={adminLanguageMenuOpen}
            value={currentLang}
            items={languageOptions}
            disabled={languageBusy}
            onOpenChange={setAdminLanguageMenuOpen}
            onValueChange={changeLanguage}
          >
            <Select.Trigger
              class="admin-language-trigger"
              aria-label={t("wa_settings_language", {}, at("language", {}, "Language"))}
            >
              <span>
                <strong>{t("wa_settings_language", {}, at("language", {}, "Language"))}</strong>
                <small>
                  <span class="emoji-flag" aria-hidden="true"
                    >{currentLanguageOption?.flag || "🏳️"}</span
                  >
                  {currentLanguageOption?.label || currentLang}
                </small>
              </span>
              <ChevronsUpDown size={14} />
            </Select.Trigger>
            <Select.Content class="language-select-content" side="top" align="start" sideOffset={8}>
              <Select.Viewport class="language-select-viewport">
                {#each languageOptions as option (option.value)}
                  <Select.Item
                    value={option.value}
                    label={option.label}
                    class="language-select-item"
                  >
                    <span class="language-select-item-main">
                      <span class="emoji-flag" aria-hidden="true">{option.flag}</span>
                      <span>{option.label}</span>
                    </span>
                    <Check size={15} class="language-select-item-check" />
                  </Select.Item>
                {/each}
              </Select.Viewport>
            </Select.Content>
          </Select.Root>
        </div>
      {/if}
      <a
        class="admin-version-link"
        tabindex="0"
        href={appRepositoryUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={at("documents_list_title", {}, "Documents")}
      >
        <span>remnawave-minishop</span>
        <span>{appVersion || "dev+local"}</span>
      </a>
    </div>
  </aside>

  <section class="admin-content" data-scroll-container inert={sidebarDrawerOpen}>
    <header class="admin-header" class:is-user-detail={Boolean(usersStore.openedUser)}>
      <div style="display:flex; align-items:center; gap:12px; min-width:0;">
        <button
          bind:this={sidebarToggle}
          type="button"
          class="admin-mobile-toggle"
          onclick={() => (sidebarOpen = !sidebarOpen)}
          aria-label={at("menu", {}, "Menu")}
          aria-expanded={sidebarOpen}
          aria-controls={`${navigationId}-sidebar`}
        >
          <Menu size={18} />
        </button>
        {#if usersStore.openedUser}
          <AdminButton
            variant="ghost"
            size="sm"
            data-admin-action="back-from-user"
            onclick={onCloseUser}
          >
            <ArrowLeft size={16} />{at("user_back", {}, "Back to previous section")}
          </AdminButton>
        {:else}
          <div class="admin-header-title">
            {#if resourceArea}<small class="resource-crumb"
                >{active === "service-plans"
                  ? at("console_people_services")
                  : at("console_inventory")} / {meta.title}</small
              >{/if}
            <div class="admin-header-title-line">
              <h2>{customerArea ? at("console_people_services") : meta.title}</h2>
              {#if active === "logs"}
                <span class="admin-header-count" title={at("total", {}, "Total")}
                  >{Number(logsStore.logsTotal || 0)}</span
                >
              {/if}
            </div>
            {#if serviceModel.independent && active === "appearance"}
              <small>{at("appearance_service_subtitle")}</small>
            {:else if meta.subtitle && !customerArea && !resourceArea}<small>{meta.subtitle}</small
              >{/if}
          </div>
        {/if}
      </div>
      {#if !usersStore.openedUser && customerArea}
        <AdminButton
          variant="primary"
          class="customer-activation"
          onclick={(event) => {
            trigger = event.currentTarget as HTMLButtonElement;
            activating = true;
          }}
        >
          <Plus size={16} />{at("console_activation_short")}
        </AdminButton>
        {#if activating}
          {#await import("./sections/overview/OverviewActivation.svelte") then { default: Activation }}
            <Activation
              {api}
              {at}
              activate
              initialQuery=""
              onclose={() => {
                activating = false;
                void tick().then(() => trigger?.focus());
              }}
              onopen={(id) => {
                activating = false;
                onOpenUserCard(id);
              }}
            />
          {/await}
        {/if}
      {:else if !usersStore.openedUser}
        <AdminHeaderActions
          {active}
          {at}
          {dirtyCount}
          {settingsSaving}
          {syncBusy}
          {translationsDirtyCount}
          {translationsSaving}
          onCreateAd={() => adsStore.setCreateOpen(true)}
          onCreateCode={() => promosStore.setCreateOpen(true)}
          onCreateDocument={documentsStore.openCreateDocument}
          onCreateTariff={tariffsStore.openCreateTariff}
          {onExportPayments}
          onSaveSettings={() => settingsStore.saveSettings(onSaveSettings)}
          onSaveTranslations={() => translationsStore.saveTranslations(onSaveTranslations)}
          onSyncStats={statsStore.triggerSync}
        />
      {/if}
    </header>

    <!-- The panel scrolls here, not on the document, so overlays freeze it by
         this marker (see lib/webapp/scrollLock.ts). -->
    <main class="admin-main" data-scroll-container>
      {#if usersStore.openedUser}
        {#if UserDetailPageComponent}
          <UserDetailPageComponent
            {at}
            {fmtDate}
            {fmtDateShort}
            {fmtMoney}
            {resolvedAvatarUrl}
            {userDisplayName}
            {userSecondaryName}
            {userInitials}
            {userTelegramProfileLink}
            {userTelegramProfileLinkKind}
            {openTelegramProfileLink}
            {paymentStatusVariant}
            {onOpenPaymentCard}
            {onOpenPartnerCard}
            {trafficPercentValue}
            {trafficLeftLabel}
            {trafficOfLabel}
            {routePrefix}
          />
        {:else}
          <div class="admin-section-loading" aria-busy="true" aria-live="polite">
            {at("loading", {}, "Loading…")}
          </div>
        {/if}
      {/if}
      <div
        hidden={Boolean(usersStore.openedUser)}
        style:display={usersStore.openedUser ? "none" : undefined}
      >
        <ConfigAlertsBanner {at} section={active} onNavigate={onSetActive} />
        {#key `${active}:${runtimeSectionEntry}`}
          <div
            class="admin-section-stage"
            data-admin-active-section={active}
            in:fade={sectionFade()}
          >
            <AdminSectionTabs
              sectionId={active}
              {currentLang}
              {at}
              {availableFeatures}
              {featuresResolved}
              {routePrefix}
              {onOpenUserCard}
              onNavigateSection={onSetActive}
            >
              {#snippet section()}
                {#if activeSectionComponent}
                  {@const ActiveSectionComponent = activeSectionComponent}
                  <ActiveSectionComponent
                    {api}
                    runtimeViewId={ADMIN_SECTIONS.find((section) => section.id === active)
                      ?.runtimeViewId}
                    runtimeEntry={ADMIN_SECTIONS.find((section) => section.id === active)
                      ?.runtimeEntry}
                    {at}
                    {availableFeatures}
                    {brand}
                    {currentLang}
                    {fmtDate}
                    {fmtDateShort}
                    {fmtMoney}
                    {featureAvailable}
                    {featuresResolved}
                    onSettingsSaved={onSaveSettings}
                    onTranslationsSaved={onSaveTranslations}
                    {paymentStatusVariant}
                    {panelStatusBadge}
                    {resolvedAvatarUrl}
                    {routePrefix}
                    {settingsPath}
                    {userDisplayName}
                    {userInitials}
                    {userSecondaryName}
                    {appFaviconUrl}
                    {appFaviconUseCustom}
                    {appRepositoryUrl}
                    {onOpenUserCard}
                    {onOpenPaymentCard}
                    {onOpenUsersFilter}
                    {onUsersFiltersChange}
                    {onOpenSettingsPath}
                    {onSettingsPathChange}
                    {initialTicketId}
                    onNavigateSection={onSetActive}
                  />
                {:else if activeSectionLoading}
                  <div class="admin-section-loading" aria-busy="true" aria-live="polite">
                    <span class="admin-skeleton admin-skeleton-line admin-skeleton-line-short"
                    ></span>
                    <span class="admin-skeleton admin-skeleton-line admin-skeleton-line-strong"
                    ></span>
                    <span class="admin-skeleton admin-skeleton-line"></span>
                  </div>
                {/if}
              {/snippet}
            </AdminSectionTabs>
          </div>
        {/key}
      </div>
    </main>
  </section>
</div>

<AdminLazyModals
  {at}
  {fmtDate}
  {fmtMoney}
  {paymentStatusVariant}
  {onOpenPaymentUserCard}
  {onOpenPaymentPromoCard}
  {onOpenPartnerCard}
  {routePrefix}
/>

<style>
  .admin-nav[hidden] {
    display: none;
  }
</style>
