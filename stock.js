import { createClient } from './supabase-js.bundle.mjs';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';
import { loadingFetch, withLoading } from './loading.js?v=loading-5';
import { initMessaging } from './messaging.js?v=messaging-7';

const companies = {
  print: {
    name: 'BS PRINT',
    invoiceDescription: `VENTE DES MATERIELS DE BUREAU ET ELECTRONIQUE
SERVICE DE FILMAGE, VIDEO, PHOTOGRAPHIE ET INFOGRAPHIE
IMPRESSION DES AFFICHES, CARTES DE SERVICE ET DE VISITE,
TRACTS, INSIGNES, ENVELOPPES, T-SHIRT, CHEMISE, TASSE,
AGENDA, CALENDRIER, ROLL UP ET TOUT SUPPORT`,
    pharma: false
  },
  cafe: {
    name: 'BS CAFÉ',
    invoiceDescription: 'VENTE DE CAFÉ, BOISSONS, RESTAURATION ET SERVICES ASSOCIÉS',
    pharma: false
  },
  pharma: {
    name: 'BS PHARMA',
    invoiceDescription: 'VENTE DE PRODUITS PHARMACEUTIQUES, MATÉRIEL MÉDICAL ET ARTICLES DE SANTÉ',
    pharma: true
  },
  tech: {
    name: 'BS TECH',
    invoiceDescription: 'VENTE DE MATÉRIEL INFORMATIQUE ET ÉLECTRONIQUE, MAINTENANCE ET SERVICES NUMÉRIQUES',
    pharma: false
  }
};
const COMPANY_COLUMNS = 'company_key, nom, compagnie_mere, actif, invoice_description, pharma, sous_compagnie_id, sous_compagnies (logo, visible_publiquement, public_phone)';
const COMPANY_DIRECTORY_LIMIT = 50;
const COMPANY_SEARCH_LIMIT = 50;
const publicSiteUrl = 'https://bsgroupasbl.github.io/';
const searchParams = new URLSearchParams(window.location.search);
const hashParams = new URLSearchParams(window.location.hash.slice(1));
const requestedCompany = searchParams.get('company');
const organisationKey = searchParams.get('org') || localStorage.getItem('bs_organisation') || 'bs-group';
const organisationName = organisationKey === 'bs-team' ? 'BS TEAM' : organisationKey === 'all' ? 'ALL' : 'BS GROUP';
const sidebarLogo = document.querySelector('.workspace-sidebar-logo');
const headerLogo = document.querySelector('#app-header-logo');
localStorage.setItem('bs_organisation', organisationKey);
if (organisationKey === 'bs-team') {
  const wordmark = document.querySelector('.app-header .wordmark');
  if (wordmark?.firstChild) wordmark.firstChild.textContent = 'BS TEAM ';
  for (const brandEyebrow of document.querySelectorAll('.auth-brand-eyebrow')) {
    brandEyebrow.textContent = 'BS TEAM · Espace entreprise';
  }
  applyCompanyLogo(null);
  document.title = 'Gestion de stock | BS TEAM';
}
let inviteFlow = searchParams.get('invite') === '1'
  || ['invite', 'recovery'].includes(hashParams.get('type') || '');
const storedCompany = localStorage.getItem(`bs_company:${organisationKey}`) || localStorage.getItem('bs_company');
const activeCompanyKey = sessionStorage.getItem(`bs_active_company:${organisationKey}`);
let companyKey = companies[requestedCompany]
  ? requestedCompany
  : companies[activeCompanyKey]
    ? activeCompanyKey
    : companies[storedCompany]
      ? storedCompany
      : 'print';
let company = companies[companyKey];

const offlineBanner = document.querySelector('#offline-banner');
const offlineResumeButton = document.querySelector('#offline-resume-button');
const loginPanel = document.querySelector('#login-panel');
const sessionLockDialog = document.querySelector('#session-lock-dialog');
const sessionRenewalForm = document.querySelector('#session-renewal-form');
const sessionRenewalButton = document.querySelector('#session-renewal-button');
const sessionRenewalMessage = document.querySelector('#session-renewal-message');
const renewalFullNameInput = document.querySelector('#renewal-full-name');
const renewalPasswordInput = document.querySelector('#renewal-password');
const toggleRenewalPasswordVisibilityButton = document.querySelector('#toggle-renewal-password-visibility');
const showRenewalPasswordResetButton = document.querySelector('#show-renewal-password-reset-button');
const passwordResetPanel = document.querySelector('#password-reset-panel');
const passwordSetupPanel = document.querySelector('#password-setup-panel');
const inventoryPanel = document.querySelector('#inventory-panel');
const loginForm = document.querySelector('#login-form');
const loginSubmitButton = document.querySelector('#login-submit-button');
const loginCompanySelect = document.querySelector('#login-company');
const passwordInput = document.querySelector('#password');
const togglePasswordVisibilityButton = document.querySelector('#toggle-password-visibility');
const passwordResetForm = document.querySelector('#password-reset-form');
const passwordResetMessage = document.querySelector('#password-reset-message');
const passwordResetSubmitButton = document.querySelector('#password-reset-submit-button');
const showPasswordResetButton = document.querySelector('#show-password-reset-button');
const backToLoginButton = document.querySelector('#back-to-login-button');
const passwordSetupForm = document.querySelector('#password-setup-form');
const passwordSetupMessage = document.querySelector('#password-setup-message');
const passwordSetupSubmitButton = document.querySelector('#password-setup-submit-button');
const installGroupButton = document.querySelector('#install-group-button');
const installTeamButton = document.querySelector('#install-team-button');
const installConfirmButton = document.querySelector('#install-confirm-button');
const installStatus = document.querySelector('#install-status');
const installVerifyDialog = document.querySelector('#install-verify-dialog');
const installVerifyForm = document.querySelector('#install-verify-form');
const installVerifyButton = document.querySelector('#install-verify-button');
const installVerifyCancelButton = document.querySelector('#install-verify-cancel-button');
const installVerifyMessage = document.querySelector('#install-verify-message');
const installVerifyPasswordInput = document.querySelector('#install-verify-password');
const productForm = document.querySelector('#product-form');
const productNameInput = productForm.querySelector('[name="name"]');
const productSkuInput = productForm.querySelector('[name="sku"]');
const productQuantityInput = productForm.querySelector('[name="quantity"]');
const productPriceCurrencyField = document.querySelector('#product-price-currency-field');
const productUnitPriceInput = document.querySelector('#product-unit-price');
const productUnitPriceLabel = document.querySelector('#product-unit-price-label');
const productCurrencyBadge = document.querySelector('#product-currency-badge');
const productCurrencyPicker = document.querySelector('#product-currency-picker');
const productDetailsGrid = document.querySelector('#product-details-grid');
const productMatchMessage = document.querySelector('#product-match-message');
const saleForm = document.querySelector('#sale-form');
const salesPanel = document.querySelector('#sales-panel');
const salesZonesList = document.querySelector('#sales-zones-list');
const dashboardContext = document.querySelector('#dashboard-context');
const dashboardProductsCount = document.querySelector('#dashboard-products-count');
const dashboardStockMeta = document.querySelector('#dashboard-stock-meta');
const dashboardAlertsCount = document.querySelector('#dashboard-alerts-count');
const dashboardAlertsMeta = document.querySelector('#dashboard-alerts-meta');
const dashboardSalesCount = document.querySelector('#dashboard-sales-count');
const dashboardSalesTotal = document.querySelector('#dashboard-sales-total');
const dashboardFinanceCount = document.querySelector('#dashboard-finance-count');
const dashboardFinanceTotal = document.querySelector('#dashboard-finance-total');
const dashboardInvoicesCount = document.querySelector('#dashboard-invoices-count');
const dashboardInvoicesMeta = document.querySelector('#dashboard-invoices-meta');
const dashboardCreditCount = document.querySelector('#dashboard-credit-count');
const dashboardCreditTotal = document.querySelector('#dashboard-credit-total');
const saleZonePreview = document.createElement('div');
saleZonePreview.className = 'sale-zone-preview';
saleZonePreview.hidden = true;
const documentPrintArea = document.createElement('div');
documentPrintArea.id = 'document-print';
document.body.append(documentPrintArea);
const salesEmptyState = document.querySelector('#sales-empty-state');
const saleProductInput = document.querySelector('#sale-product');
const saleProductSuggestions = document.querySelector('#sale-product-suggestions');
const productNameSuggestions = document.querySelector('#product-name-suggestions');
const stockSearchSuggestions = document.querySelector('#stock-search-suggestions');
const financeProductSuggestions = document.querySelector('#finance-product-suggestions');
const restockProductSuggestions = document.querySelector('#restock-product-suggestions');
const saleQuantityInput = document.querySelector('#sale-quantity');
const pendingSalesBanner = document.querySelector('#pending-sales-banner');
const PENDING_SALES_STORAGE_KEY = 'bs_pending_sales';
const PENDING_SALES_LIMIT = 50;
const CREDIT_ZONES_STORAGE_KEY = 'bs_credit_zones';
const CREDIT_ZONES_LIMIT = 200;
const CREDIT_DB_NAME = 'bs-group-credit';
const CREDIT_DB_VERSION = 1;
const PENDING_CREDIT_SALES_STORAGE_KEY = 'bs_pending_credit_sales';
const PENDING_CREDIT_PAYMENTS_STORAGE_KEY = 'bs_pending_credit_payments';
const OFFLINE_COMPANIES_STORAGE_KEY = 'bs_offline_companies';
const OFFLINE_PROFILE_STORAGE_KEY = 'bs_offline_profile_v2';
const OFFLINE_PERMISSIONS_STORAGE_KEY = 'bs_offline_permissions_v2';
const OFFLINE_PRODUCTS_STORAGE_KEY = 'bs_offline_products_v2';
const OFFLINE_SALES_STORAGE_KEY = 'bs_offline_sales_v2';
const RESTOCK_HISTORY_STORAGE_KEY = 'bs_restock_history';
const RESTOCK_HISTORY_LIMIT = 300;

function readLocalStorageArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStorageArray(key, items, limit, messageElement, overflowMessage) {
  const fallbackMessage = 'Stockage local plein : certaines données n’ont pas pu être enregistrées.';
  if (items.length > limit) {
    showMessage(messageElement, overflowMessage || fallbackMessage, true);
    return false;
  }
  try {
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    showMessage(messageElement, fallbackMessage, true);
    return false;
  }
}

function writeOfflineCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readOfflineCache(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function isOfflineNetworkError(error) {
  if (!navigator.onLine) return true;
  if (!error) return false;
  return error.status === 0
    || /failed to fetch|networkerror|network request failed|fetch failed|load failed/i.test(String(error.message || error));
}

function offlineScope() {
  return `${organisationKey}:${companyKey}`;
}

function generateUuid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function openCreditDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const request = indexedDB.open(CREDIT_DB_NAME, CREDIT_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('credit_sales')) db.createObjectStore('credit_sales', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('credit_payments')) db.createObjectStore('credit_payments', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function creditDbPut(storeName, value) {
  const db = await openCreditDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      transaction.objectStore(storeName).put(value);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function creditDbGetAll(storeName) {
  const db = await openCreditDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readonly');
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function getPendingSales() {
  return readLocalStorageArray(PENDING_SALES_STORAGE_KEY);
}

function savePendingSales(sales) {
  const saved = writeLocalStorageArray(
    PENDING_SALES_STORAGE_KEY,
    sales,
    PENDING_SALES_LIMIT,
    saleMessage,
    'Trop de ventes en attente. Synchronisez-les avant d’enregistrer une nouvelle vente.'
  );
  updatePendingSalesBanner();
  return saved;
}

function updatePendingSalesBanner() {
  const pending = getPendingSales();
  if (pending.length > 0) {
    pendingSalesBanner.hidden = false;
    pendingSalesBanner.textContent = `⚠︝ ${pending.length} vente(s) en attente de synchronisation (hors-ligne). Synchronisation automatique dès le retour de la connexion…`;
  } else {
    pendingSalesBanner.hidden = true;
    pendingSalesBanner.textContent = '';
  }
}

async function syncPendingSales() {
  const pending = getPendingSales();
  if (pending.length === 0 || !navigator.onLine) return;

  updatePendingSalesBanner();
  let syncedAny = false;
  const remaining = [];

  for (const batch of pending) {
    try {
      const { data, error } = await supabase.rpc('record_sales', {
        p_items: batch.items
      });
      if (error) {
        remaining.push(batch);
      } else {
        syncedAny = true;
        const batchId = data?.[0]?.sale_batch_id || null;
        if (batchId && batch.createdAt) {
          for (const zone of creditZones) {
            if (zone.pendingBatchCreatedAt === batch.createdAt) {
              zone.saleBatchId = batchId;
              zone.pendingBatchCreatedAt = null;
              void registerCreditSaleOnServer(zone);
            }
          }
          saveCreditZones();
        }
      }
    } catch {
      remaining.push(batch);
    }
  }

  savePendingSales(remaining);
  if (syncedAny) {
    showMessage(saleMessage, 'Ventes en attente synchronisées avec succès !');
    await Promise.all([loadProducts(), loadSales()]);
  }
}

function syncOfflineBanner() {
  if (offlineBanner) offlineBanner.hidden = navigator.onLine;
}

syncOfflineBanner();
window.addEventListener('offline', syncOfflineBanner);
window.addEventListener('online', () => {
  syncOfflineBanner();
  void syncPendingSales();
  void syncPendingCreditPayments();
  if (profile) {
    void Promise.all([loadCompanyDirectory(true), loadProducts(), loadSales()]);
  }
});
const salePriceCurrencyField = document.querySelector('#sale-price-currency-field');
const saleUnitPriceInput = document.querySelector('#sale-unit-price');
const saleUnitPriceLabel = document.querySelector('#sale-unit-price-label');
const saleCurrencyBadge = document.querySelector('#sale-currency-badge');
const saleCurrencyPicker = document.querySelector('#sale-currency-picker');
const saleTotal = document.querySelector('#sale-total');
const saleMessage = document.querySelector('#sale-message');
const saleAddButton = document.querySelector('#sale-add-button');
const saleInjectStockButton = document.querySelector('#sale-inject-stock-button');
const saleSubmitButton = document.querySelector('#sale-submit-button');
const saleCartSection = document.querySelector('#sale-cart-section');
const saleCartRows = document.querySelector('#sale-cart-rows');
const saleCartTotal = document.querySelector('#sale-cart-total');
const salesStartInput = document.querySelector('#sales-date-start');
const salesEndInput = document.querySelector('#sales-date-end');
const salesStartPicker = document.querySelector('#sales-date-start-picker');
const salesEndPicker = document.querySelector('#sales-date-end-picker');
const salesRangeForm = document.querySelector('#sales-range-form');
const salesFilterButton = document.querySelector('#sales-filter-button');
const salesPeriodLabel = document.querySelector('#sales-period-label');
const salesPeriodTotal = document.querySelector('#sales-period-total');
const financeExpensesSummaryButton = document.querySelector('#finance-expenses-summary-button');
const financeExpensesLabel = document.querySelector('#finance-expenses-label');
const financeExpensesAmounts = document.querySelector('#finance-expenses-amounts');
const financeExchangeRateInput = document.querySelector('#finance-exchange-rate');
const financeExchangeRateMessage = document.querySelector('#finance-exchange-rate-message');
const financeCashTotal = document.querySelector('#finance-cash-total');
const financeTotalUsd = document.querySelector('#finance-total-usd');
const financeCashDetail = document.querySelector('#finance-cash-detail');
const financeExpensesDetailDialog = document.querySelector('#finance-expenses-detail-dialog');
const financeExpensesDetailLabel = document.querySelector('#finance-expenses-detail-label');
const financeExpensesDetailRows = document.querySelector('#finance-expenses-detail-rows');
const financeExpensesDetailTotal = document.querySelector('#finance-expenses-detail-total');
const stockEntryDialog = document.querySelector('#stock-entry-dialog');
const stockIntakeAlert = document.querySelector('#stock-intake-alert');
const stockIntakeAlertMessage = document.querySelector('#stock-intake-alert-message');
const stockIntakeAddButton = document.querySelector('#stock-intake-add-button');
const inventoryDialog = document.querySelector('#inventory-dialog');
const deleteReasonDialog = document.querySelector('#delete-reason-dialog');
const invoiceManagementDialog = document.querySelector('#invoice-management-dialog');
const restockDialog = document.querySelector('#restock-dialog');
const userAdminDialog = document.querySelector('#user-admin-dialog');
const managedUsersSearch = document.querySelector('#managed-users-search');
const managedUsersMessage = document.querySelector('#managed-users-message');
const managedUsersListPanel = document.querySelector('#managed-users-list-panel');
const managedUsersRows = document.querySelector('#managed-users-rows');
const managedUsersEmpty = document.querySelector('#managed-users-empty');
const userEditPanel = document.querySelector('#user-edit-panel');
const userEditForm = document.querySelector('#user-edit-form');
const userEditCancelButton = document.querySelector('#user-edit-cancel-button');
const userEditSaveButton = document.querySelector('#user-edit-save-button');
const userEditResetPasswordButton = document.querySelector('#user-edit-reset-password-button');
const editUserCompany = document.querySelector('#edit-user-company');
const editUserRole = document.querySelector('#edit-user-role');
const userPasswordPanel = document.querySelector('#user-password-panel');
const userPasswordForm = document.querySelector('#user-password-form');
const userPasswordCancelButton = document.querySelector('#user-password-cancel-button');
const userPasswordTarget = document.querySelector('#user-password-target');
const userPasswordMessage = document.querySelector('#user-password-message');
const userPasswordSubmitButton = document.querySelector('#user-password-submit-button');
const userPasswordEmailButton = document.querySelector('#user-password-email-button');
const directPasswordFields = document.querySelector('#direct-password-fields');
const managedNewPassword = document.querySelector('#managed-new-password');
const managedConfirmPassword = document.querySelector('#managed-confirm-password');
const openDashboardButton = document.querySelector('#open-dashboard-button');
const dashboardStrip = document.querySelector('#dashboard-strip');
const openStockEntryButton = document.querySelector('#open-stock-entry-button');
const openInventoryButton = document.querySelector('#open-inventory-button');
const openRestockButton = document.querySelector('#open-restock-button');
const openInvoiceManagementButton = document.querySelector('#open-invoice-management-button');
const openUserAdminButton = document.querySelector('#open-user-admin-button');
const openMessagingButton = document.querySelector('#open-messaging-button');
const openFinanceButton = document.querySelector('#open-finance-button');
const workspaceMenuToggle = document.querySelector('#workspace-menu-toggle');
const workspaceMenuSlot = document.querySelector('.workspace-menu');
const sidebarToggleSlot = document.querySelector('#workspace-sidebar-toggle-slot');
const workspaceActions = document.querySelector('#workspace-actions');
const messagingDialog = document.querySelector('#messaging-dialog');
const financeDialog = document.querySelector('#finance-dialog');
const financePanel = document.querySelector('#finance-panel');
const financeMessage = document.querySelector('#finance-message');
const financeRows = document.querySelector('#finance-rows');
const financeEmptyState = document.querySelector('#finance-empty-state');
const financeStartInput = document.querySelector('#finance-date-start');
const financeEndInput = document.querySelector('#finance-date-end');
const financeStartPicker = document.querySelector('#finance-date-start-picker');
const financeEndPicker = document.querySelector('#finance-date-end-picker');
const financeRangeForm = document.querySelector('#finance-range-form');
const financeDateToggleButton = document.querySelector('#finance-date-toggle-button');
const financeApplyFilterButton = document.querySelector('#finance-apply-filter-button');
const financePeriodLabel = document.querySelector('#finance-period-label');
const financePeriodTotal = document.querySelector('#finance-period-total');
const financeOptionsButton = document.querySelector('#finance-options-button');
const financeAdvancedDialog = document.querySelector('#finance-advanced-dialog');
const financeSellerInput = document.querySelector('#finance-seller');
const financeProductInput = document.querySelector('#finance-product');
const financeResetButton = document.querySelector('#finance-reset-button');
const financeFilterResult = document.querySelector('#finance-filter-result');
const financeFilterRows = document.querySelector('#finance-filter-rows');
const financeFilterTotal = document.querySelector('#finance-filter-total');
const financeStockEstimateButton = document.querySelector('#finance-stock-estimate-button');
const stockEstimateDialog = document.querySelector('#stock-estimate-dialog');
const stockEstimateTotalLabel = document.querySelector('#stock-estimate-total-label');
const stockEstimateTotal = document.querySelector('#stock-estimate-total');
const stockEstimateSearch = document.querySelector('#stock-estimate-search');
const stockEstimateRows = document.querySelector('#stock-estimate-rows');
const stockEstimateEmpty = document.querySelector('#stock-estimate-empty');
const inviteUserForm = document.querySelector('#invite-user-form');
const inviteUserPanel = document.querySelector('#user-admin-panel');
const inviteMessage = document.querySelector('#invite-message');
const inviteSubmitButton = document.querySelector('#invite-submit-button');
const inviteRoleSelect = document.querySelector('#invite-role');
const companyInviteForm = document.querySelector('#company-invite-form');
const companySelect = document.querySelector('#company-select');
const companySwitcher = document.querySelector('#company-switcher');
const stockRows = document.querySelector('#stock-rows');
const inventoryList = document.querySelector('#inventory-list');
const inventoryTrash = document.querySelector('#inventory-trash');
const openTrashButton = document.querySelector('#open-trash-button');
const backToInventoryButton = document.querySelector('#back-to-inventory-button');
const trashRows = document.querySelector('#trash-rows');
const trashEmptyState = document.querySelector('#trash-empty-state');
const trashMessage = document.querySelector('#trash-message');
const invoiceManagementRows = document.querySelector('#invoice-management-rows');
const invoiceManagementEmptyState = document.querySelector('#invoice-management-empty-state');
const invoiceManagementMessage = document.querySelector('#invoice-management-message');
const restockRows = document.querySelector('#restock-rows');
const restockEmptyState = document.querySelector('#restock-empty-state');
const restockMessage = document.querySelector('#restock-message');
const restockAddCustomButton = document.querySelector('#restock-add-custom-button');
const restockPrintButton = document.querySelector('#restock-print-button');
const restockSelectAll = document.querySelector('#restock-select-all');
const restockHistoryButton = document.querySelector('#restock-history-button');
const restockHistoryBackButton = document.querySelector('#restock-history-back-button');
const restockHistoryView = document.querySelector('#restock-history-view');
const restockPanel = document.querySelector('#restock-panel');
const restockHistoryDate = document.querySelector('#restock-history-date');
const restockHistoryRows = document.querySelector('#restock-history-rows');
const restockHistoryEmpty = document.querySelector('#restock-history-empty');
const restockHistoryMessage = document.querySelector('#restock-history-message');
const restockPrintDialog = document.querySelector('#restock-print-dialog');
const restockPrintContent = document.querySelector('#restock-print-content');
const restockPrintConfirmButton = document.querySelector('#restock-print-confirm-button');
const openCreditSalesButton = document.querySelector('#open-credit-sales-button');
const creditSalesDialog = document.querySelector('#credit-sales-dialog');
const creditZonesList = document.querySelector('#credit-zones-list');
const openExpensesButton = document.querySelector('#open-expenses-button');
const expensesDialog = document.querySelector('#expenses-dialog');
const expenseForm = document.querySelector('#expense-form');
const expenseFormMessage = document.querySelector('#expense-form-message');
const expensesListMessage = document.querySelector('#expenses-list-message');
const expensesRows = document.querySelector('#expenses-rows');
const expenseDateInput = document.querySelector('#expense-date');
const expenseSubmitButton = document.querySelector('#expense-submit-button');
const expensesPendingContainer = document.querySelector('#expenses-pending-container');
const expenseAddPendingButton = document.querySelector('#expense-add-pending-button');
const expensesPendingRows = document.querySelector('#expenses-pending-rows');
const expensesPendingTotal = document.querySelector('#expenses-pending-total');
const expensesPendingMessage = document.querySelector('#expenses-pending-message');
const expenseDateStartInput = document.querySelector('#expense-date-start');
const expenseDateEndInput = document.querySelector('#expense-date-end');
const expenseDateStartPicker = document.querySelector('#expense-date-start-picker');
const expenseDateEndPicker = document.querySelector('#expense-date-end-picker');
let pendingExpenses = [];
const creditZonePreview = document.createElement('div');
creditZonePreview.className = 'credit-zone-preview';
creditZonePreview.hidden = true;
const creditSalesEmpty = document.querySelector('#credit-sales-empty');
const creditSalesTotal = document.querySelector('#credit-sales-total');
const creditSalesMessage = document.querySelector('#credit-sales-message');
const creditShowPaidCheckbox = document.querySelector('#credit-show-paid-checkbox');
const creditPaymentDialog = document.querySelector('#credit-payment-dialog');
const creditPaymentForm = document.querySelector('#credit-payment-form');
const creditPaymentMessage = document.querySelector('#credit-payment-message');
const creditPaymentTotal = document.querySelector('#credit-payment-total');
const creditPaymentPaid = document.querySelector('#credit-payment-paid');
const creditPaymentRemaining = document.querySelector('#credit-payment-remaining');
const creditPaymentAmount = document.querySelector('#credit-payment-amount');
const creditPaymentSubmitButton = document.querySelector('#credit-payment-submit-button');
const creditSaleDialog = document.querySelector('#credit-sale-dialog');
const creditSaleForm = document.querySelector('#credit-sale-form');
const creditSaleMessage = document.querySelector('#credit-sale-message');
const creditSaleProductSummary = document.querySelector('#credit-sale-product-summary');
const creditClientNameInput = document.querySelector('#credit-client-name');
const creditClientPhoneInput = document.querySelector('#credit-client-phone');
const creditZonePrintDialog = document.querySelector('#credit-zone-print-dialog');
const creditZonePrintContent = document.querySelector('#credit-zone-print-content');
const creditZonePrintConfirmButton = document.querySelector('#credit-zone-print-confirm-button');
const workspaceDialogs = [stockEntryDialog, inventoryDialog, deleteReasonDialog, invoiceManagementDialog, userAdminDialog, restockDialog, messagingDialog, financeDialog, stockEstimateDialog, creditSalesDialog, expensesDialog, financeExpensesDetailDialog, creditPaymentDialog, creditZonePrintDialog];
const messaging = initMessaging(() => supabase, {
  onOpenCompanyConversation: async (targetCompanyKey, conversationId, extra = {}) => {
    if (!targetCompanyKey || !companies[targetCompanyKey]) return false;
    if (profile && !isAdminRole(profile.role) && targetCompanyKey !== profile.company) return false;
    if (targetCompanyKey !== companyKey) {
      companyKey = targetCompanyKey;
      companySelect.value = companyKey;
      if (organisationKey === 'bs-team') {
        const companyName = companies[companyKey]?.name;
        if (companyName) localStorage.setItem('bs_sous_compagnie', companyName);
      }
      syncCompanyDisplay();
      cancelEdit();
      clearSaleCart();
      resetSaleForm();
      clearPendingSaleStockIntake();
      await Promise.all([loadProducts(), loadSales()]);
    }
    if (openMessagingButton && !openMessagingButton.hidden && messagingDialog && !messagingDialog.open) {
      messagingDialog.showModal();
    }
    const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
    messaging?.start(companyKey, company?.name, activeUserId, displayName, {
      initialConversationId: conversationId,
      initialCallId: extra?.callId || null,
      initialCallAction: extra?.callAction || ''
    });
    return true;
  }
});
const deleteReasonForm = document.querySelector('#delete-reason-form');
const deleteReasonTitle = document.querySelector('#delete-reason-title');
const deleteReasonItemName = document.querySelector('#delete-reason-item-name');
const deleteReasonInput = document.querySelector('#delete-reason');
const deleteReasonMessage = document.querySelector('#delete-reason-message');
const deleteReasonSubmitButton = document.querySelector('#delete-reason-submit-button');
const searchInput = document.querySelector('#search-input');
const emptyState = document.querySelector('#empty-state');
const noResults = document.querySelector('#no-results');
const loginMessage = document.querySelector('#login-message');
const inventoryMessage = document.querySelector('#inventory-message');
const stockAlerts = document.querySelector('#stock-alerts');
const stockAlertList = document.querySelector('#stock-alert-list');
const stockAlertExpiryList = document.querySelector('#stock-alert-expiry-list');
const stockAlertsStockCount = document.querySelector('#stock-alerts-stock-count');
const stockAlertsExpiryCount = document.querySelector('#stock-alerts-expiry-count');
const stockAlertsStockEmpty = document.querySelector('#stock-alerts-stock-empty');
const stockAlertsExpiryEmpty = document.querySelector('#stock-alerts-expiry-empty');
const setupMessage = document.querySelector('#setup-message');
const productFormTitle = document.querySelector('#product-form-title');
const productSubmitButton = document.querySelector('#product-submit-button');
const productSubmitLabel = document.querySelector('#product-submit-label');
const productSubmitIcon = document.querySelector('#product-submit-icon');
const cancelEditButton = document.querySelector('#cancel-edit-button');
const roleLabels = { admin: 'Super administrateur', manager: 'Administrateur gestionnaire', viewer: 'Consultant' };
const permissionLabels = {
  edit_stock: 'Entrée en stock et modification des produits',
  create_sale: 'Enregistrer une vente',
  credit_sales: 'Ventes à crédit',
  view_inventory: 'Consulter le stock',
  view_sales: 'Consulter les ventes',
  print_invoice: 'Imprimer les factures',
  restock: 'Réapprovisionnement rapide',
  manage_users: 'Gérer les utilisateurs',
  manage_companies: 'Gérer les entreprises',
  manage_finance: 'Consulter les finances',
  manage_trash: 'Corbeille du stock',
  manage_invoices: 'Gérer les factures',
  switch_company: 'Changer d’entreprise',
  delete_sale: 'Supprimer une vente',
  delete_invoice: 'Supprimer une facture',
  restore_sale: 'Restaurer une vente',
  restore_invoice: 'Restaurer une facture',
  create_expense: 'Dépenses (enregistrer)',
  view_expenses: 'Dépenses (consulter)'
};
const permissionKeys = Object.keys(permissionLabels);
const defaultRolePermissions = {
  admin: new Set(permissionKeys),
  manager: new Set(['edit_stock', 'create_sale', 'credit_sales', 'view_inventory', 'view_sales', 'print_invoice', 'restock']),
  viewer: new Set(['view_inventory', 'view_sales', 'print_invoice'])
};
const idleTimeoutMs = 15 * 60 * 1000;
let supabase;
let userPermissions = new Map();
let companyDirectoryLoaded = false;
let products = [];
let profile;
let managedUsers = [];
let selectedManagedUser;
let activeUserId;
let lockedUserId;
let lockedFirstName;
let lockedLastName;
let lockedCompany;
let sessionLocked = false;
let redirectingAfterLogout = false;
let idleTimeoutId;
let lastActivityAt = 0;
let lastIdleTimerResetAt = 0;
const INSTALL_UNLOCK_MS = 5 * 60 * 1000;
const INSTALL_CHOICE_KEY = 'bs_install_choice';
const INSTALL_UNLOCK_KEY = 'bs_install_unlock_until';
const INSTALL_MANIFEST_ID = 'bs-install-manifest';
const INSTALL_MANIFESTS = {
  'bs-group': 'manifest-bs-group.json',
  'bs-team': 'manifest-bs-team.json'
};
let pendingInstallChoice = null;
let installDeferredPrompt = null;
let editingProductId = null;
let saleCart = [];
let editingCartIndex = null;
let creditCartIndex = null;

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function creditZoneRemaining(zone) {
  return Math.max(0, roundMoney(Number(zone.totalDue) - Number(zone.paid)));
}

function creditZoneStatus(zone) {
  if (creditZoneRemaining(zone) <= 0) return 'payé';
  return Number(zone.paid) > 0 ? 'partiellement payé' : 'crédit';
}

function migrateCreditZonesToCompany() {
  if (!companyKey) return false;
  let changed = false;
  for (const zone of creditZones) {
    if (zone.company) continue;
    if (zone.saleBatchId && currentSales.some((sale) => sale.sale_batch_id === zone.saleBatchId)) {
      zone.company = companyKey;
      changed = true;
    }
  }
  if (changed) saveCreditZones();
  return changed;
}

function creditZoneMatchesCompany(zone) {
  return zone?.company === companyKey;
}

function activeCreditZones() {
  return creditZones.filter((zone) => creditZoneMatchesCompany(zone) && creditZoneRemaining(zone) > 0);
}

function normalizeCreditZone(zone) {
  const paid = roundMoney(zone.paid);
  const totalDue = roundMoney(zone.totalDue);
  return {
    ...zone,
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(zone.id || ''))
      ? zone.id
      : generateUuid(),
    saleBatchId: zone.saleBatchId || null,
    pendingBatchCreatedAt: zone.pendingBatchCreatedAt || null,
    company: zone.company || null,
    totalDue,
    paid,
    remaining: Math.max(0, roundMoney(totalDue - paid)),
    statut: creditZoneStatus({ totalDue, paid }),
    payments: Array.isArray(zone.payments) ? zone.payments : [],
    updatedAt: zone.updatedAt || null
  };
}

function loadCreditZones() {
  try {
    const zones = readLocalStorageArray(CREDIT_ZONES_STORAGE_KEY);
    if (zones.length) return zones.slice(-CREDIT_ZONES_LIMIT).map(normalizeCreditZone);
    const legacy = readLocalStorageArray('bs_credit_sales');
    return legacy.map((sale) => ({
      id: `zone-legacy-${sale.date}-${sale.time || ''}-${sale.article || ''}`,
      date: sale.date,
      time: sale.time || '',
      client: sale.client || '',
      phone: sale.phone || '',
      user: sale.user || '',
      lines: [{
        article: sale.article,
        quantity: sale.quantity,
        unit: '',
        unitPrice: sale.unitPrice,
        total: sale.total,
        currency: sale.currency,
        credit: true,
        client: sale.client || '',
        phone: sale.phone || ''
      }],
      totalDue: sale.total,
      paid: 0,
      remaining: sale.total,
      currency: sale.currency
    })).slice(-CREDIT_ZONES_LIMIT).map(normalizeCreditZone);
  } catch {
    return [];
  }
}

function saveCreditZones() {
  return writeLocalStorageArray(
    CREDIT_ZONES_STORAGE_KEY,
    creditZones,
    CREDIT_ZONES_LIMIT,
    creditSalesMessage,
    'Trop de crédits enregistrés. Archivez les anciens avant d’en ajouter un nouveau.'
  );
}

let creditZones = loadCreditZones();

function queuePendingCreditSale(zone) {
  const pending = readLocalStorageArray(PENDING_CREDIT_SALES_STORAGE_KEY)
    .filter((item) => item.id !== zone.id);
  pending.push({
    id: zone.id,
    saleBatchId: zone.saleBatchId || null,
    client: zone.client || '',
    phone: zone.phone || '',
    user: zone.user || '',
    totalDue: zone.totalDue,
    paid: zone.paid,
    currency: normalizeCurrency(zone.currency)
  });
  writeLocalStorageArray(PENDING_CREDIT_SALES_STORAGE_KEY, pending, CREDIT_ZONES_LIMIT, creditSalesMessage);
}

function queuePendingCreditPayment(zone, payment) {
  const pending = readLocalStorageArray(PENDING_CREDIT_PAYMENTS_STORAGE_KEY)
    .filter((item) => item.payment?.id !== payment.id);
  pending.push({
    zone: {
      id: zone.id,
      saleBatchId: zone.saleBatchId || null,
      client: zone.client || '',
      phone: zone.phone || '',
      user: zone.user || '',
      totalDue: zone.totalDue,
      paid: zone.paid,
      currency: normalizeCurrency(zone.currency)
    },
    payment
  });
  writeLocalStorageArray(PENDING_CREDIT_PAYMENTS_STORAGE_KEY, pending, CREDIT_ZONES_LIMIT, creditSalesMessage);
}

async function registerCreditSaleOnServer(zone, queueOnFailure = true) {
  if (!supabase || !can('credit_sales') || !zone?.id) return false;
  const payload = {
    p_id: zone.id,
    p_sale_batch_id: zone.saleBatchId || null,
    p_company: companyKey || profile?.company || null,
    p_client: zone.client || '',
    p_phone: zone.phone || '',
    p_sold_by_name: zone.user || '',
    p_total_amount: zone.totalDue,
    p_paid_amount: zone.paid,
    p_currency: normalizeCurrency(zone.currency)
  };
  try {
    const { error } = await safeRpc('register_credit_sale', payload);
    if (!error) return true;
    if (queueOnFailure && (!navigator.onLine || error.message?.includes('Failed to fetch'))) queuePendingCreditSale(zone);
    return false;
  } catch {
    if (queueOnFailure) queuePendingCreditSale(zone);
    return false;
  }
}

async function syncPendingCreditSales() {
  if (!supabase || !navigator.onLine || !can('credit_sales')) return;
  const pending = readLocalStorageArray(PENDING_CREDIT_SALES_STORAGE_KEY);
  if (pending.length === 0) return;
  const remaining = [];
  for (const sale of pending) {
    const ok = await registerCreditSaleOnServer(sale, false);
    if (!ok) remaining.push(sale);
  }
  writeLocalStorageArray(PENDING_CREDIT_SALES_STORAGE_KEY, remaining, CREDIT_ZONES_LIMIT, creditSalesMessage);
}

async function recordCreditPaymentOnServer(zone, payment, queueOnFailure = true) {
  if (!supabase || !can('credit_sales')) return false;
  const registered = await registerCreditSaleOnServer(zone, queueOnFailure);
  if (!registered) return false;
  try {
    const { error } = await safeRpc('record_credit_payment', {
      p_credit_sale_id: zone.id,
      p_amount: payment.amount,
      p_payment_id: payment.id,
      p_currency: payment.currency || 'USD',
      p_paid_by_name: payment.user || ''
    });
    if (!error) return true;
    if (queueOnFailure && (!navigator.onLine || error.message?.includes('Failed to fetch'))) queuePendingCreditPayment(zone, payment);
    return false;
  } catch {
    if (queueOnFailure) queuePendingCreditPayment(zone, payment);
    return false;
  }
}

async function syncPendingCreditPayments() {
  if (!supabase || !navigator.onLine || !can('credit_sales')) return;
  await syncPendingCreditSales();
  const pending = readLocalStorageArray(PENDING_CREDIT_PAYMENTS_STORAGE_KEY);
  if (pending.length === 0) return;
  const remaining = [];
  for (const entry of pending) {
    const ok = await recordCreditPaymentOnServer(entry.zone, entry.payment, false);
    if (!ok) remaining.push(entry);
  }
  writeLocalStorageArray(PENDING_CREDIT_PAYMENTS_STORAGE_KEY, remaining, CREDIT_ZONES_LIMIT, creditSalesMessage);
  if (remaining.length < pending.length) await syncCreditSalesFromServer();
}

async function syncCreditSalesFromServer() {
  if (sessionExpiredHandled || !supabase || !navigator.onLine || !canViewCreditSales()) return;
  const [{ data: serverSales, error: salesError }, { data: serverPayments, error: paymentsError }] = await Promise.all([
    withSessionRetry(() => supabase.from('credit_sales').select('*').eq('company', companyKey)),
    withSessionRetry(() => supabase.from('credit_payments').select('*'))
  ]);
  if (salesError || paymentsError || !Array.isArray(serverSales)) return;

  const paymentsBySale = new Map();
  for (const payment of serverPayments || []) {
    if (!paymentsBySale.has(payment.credit_sale_id)) paymentsBySale.set(payment.credit_sale_id, []);
    paymentsBySale.get(payment.credit_sale_id).push(payment);
  }

  let changed = false;
  for (const serverSale of serverSales) {
    let zone = creditZones.find((item) => item.id === serverSale.id);
    if (!zone && serverSale.sale_batch_id) {
      zone = creditZones.find((item) => item.saleBatchId === serverSale.sale_batch_id);
      if (zone) {
        zone.id = serverSale.id;
        changed = true;
      }
    }
    const serverPaid = roundMoney(serverSale.paid_amount);
    const serverPayments = (paymentsBySale.get(serverSale.id) || []).map((payment) => ({
      id: payment.id,
      date: String(payment.paid_at || '').slice(0, 10),
      time: String(payment.paid_at || '').slice(11, 16),
      amount: roundMoney(payment.amount),
      currency: payment.currency || 'USD',
      user: payment.paid_by_name || ''
    }));

    if (!zone) {
      zone = normalizeCreditZone({
        id: serverSale.id,
        saleBatchId: serverSale.sale_batch_id || null,
        company: serverSale.company || companyKey,
        date: String(serverSale.created_at || '').slice(0, 10),
        time: String(serverSale.created_at || '').slice(11, 16),
        client: serverSale.client || '',
        phone: serverSale.phone || '',
        user: serverSale.sold_by_name || '',
        lines: [],
        totalDue: serverSale.total_amount,
        paid: serverPaid,
        currency: serverSale.currency || 'CDF',
        payments: serverPayments,
        updatedAt: serverSale.updated_at || null
      });
      creditZones.push(zone);
      changed = true;
      void creditDbPut('credit_sales', zone);
      continue;
    }

    const shouldUpdate = serverPaid > Number(zone.paid)
      || (serverSale.sale_batch_id && !zone.saleBatchId)
      || (!zone.company && (serverSale.company || companyKey));
    if (shouldUpdate) {
      zone.company = serverSale.company || zone.company || companyKey;
      zone.saleBatchId = serverSale.sale_batch_id || zone.saleBatchId || null;
      zone.totalDue = roundMoney(serverSale.total_amount);
      zone.paid = Math.max(roundMoney(zone.paid), serverPaid);
      zone.remaining = creditZoneRemaining(zone);
      zone.statut = creditZoneStatus(zone);
      zone.updatedAt = serverSale.updated_at || null;
      const known = new Set((zone.payments || []).map((payment) => payment.id));
      for (const payment of serverPayments) {
        if (!known.has(payment.id)) zone.payments.push(payment);
      }
      changed = true;
      void creditDbPut('credit_sales', zone);
    }
  }

  if (changed) {
    saveCreditZones();
    if (creditSalesDialog.open || salesZonesList.childElementCount) {
      renderCreditZones();
      renderSales(currentSales, activeSalesRange);
    }
  }
}

async function applyCreditPayment(zoneIndex, amount, messageElement) {
  const zone = creditZones[zoneIndex];
  if (!zone) return false;
  const remaining = creditZoneRemaining(zone);
  const value = roundMoney(amount);
  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || value <= 0) {
    showMessage(messageElement, 'Le montant payé doit être supérieur à 0.', true);
    return false;
  }
  if (value > remaining) {
    showMessage(messageElement, `Le montant ne peut pas dépasser le reste à payer (${formatMoney(remaining, zone.currency)}).`, true);
    return false;
  }

  const now = new Date();
  const payment = {
    id: generateUuid(),
    date: now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lubumbashi' }),
    time: now.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Lubumbashi', hour: '2-digit', minute: '2-digit' }),
    amount: value,
    currency: 'USD',
    user: profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Utilisateur'
  };
  const previous = {
    paid: zone.paid,
    remaining: zone.remaining,
    statut: zone.statut,
    updatedAt: zone.updatedAt,
    payments: [...(zone.payments || [])]
  };

  zone.paid = roundMoney(Number(zone.paid) + value);
  zone.remaining = creditZoneRemaining(zone);
  zone.statut = creditZoneStatus(zone);
  zone.updatedAt = now.toISOString();
  zone.payments = [...(zone.payments || []), payment];

  if (!saveCreditZones()) {
    Object.assign(zone, previous);
    return false;
  }

  try {
    await creditDbPut('credit_sales', { ...zone });
    await creditDbPut('credit_payments', { ...payment, credit_sale_id: zone.id });
  } catch {}

  if (supabase && can('credit_sales')) {
    creditPaymentSubmitButton.disabled = true;
    const synced = await recordCreditPaymentOnServer(zone, payment);
    creditPaymentSubmitButton.disabled = false;
    if (!synced && navigator.onLine) {
      showMessage(messageElement, 'Paiement enregistré localement ; la synchronisation sera réessayée automatiquement.', true);
    }
  }

  renderCreditZones();
  renderSales(currentSales, activeSalesRange);
  showMessage(
    messageElement,
    zone.statut === 'payé'
      ? 'Vente entièrement payée.'
      : `Paiement de ${formatMoney(value, 'USD')} enregistré. Reste à payer : ${formatMoney(zone.remaining, zone.currency)}.`
  );
  return true;
}

function archiveCreditZone(items, saleBatchId = null, pendingBatchCreatedAt = null) {
  if (!items.some((item) => item.credit)) return false;
  if (creditZones.length >= CREDIT_ZONES_LIMIT) {
    showMessage(creditSalesMessage, 'Trop de crédits enregistrés. Archivez les anciens avant d’en ajouter un nouveau.', true);
    return false;
  }
  const now = new Date();
  let totalDue = 0;
  let paid = 0;
  let remaining = 0;
  const lines = items.map((item) => {
    const total = item.quantity * item.unitPrice;
    totalDue += total;
    if (item.credit) remaining += total;
    else paid += total;
    return {
      article: item.name,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
      total,
      currency: item.currency,
      credit: Boolean(item.credit),
      client: item.clientName || '',
      phone: item.clientPhone || ''
    };
  });
  const firstCredit = items.find((item) => item.credit);
  const zone = normalizeCreditZone({
    id: generateUuid(),
    saleBatchId,
    pendingBatchCreatedAt,
    company: companyKey,
    date: now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lubumbashi' }),
    time: now.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Lubumbashi', hour: '2-digit', minute: '2-digit' }),
    client: firstCredit?.clientName || '',
    phone: firstCredit?.clientPhone || '',
    user: profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Utilisateur',
    lines,
    totalDue,
    paid,
    remaining,
    currency: items[0]?.currency || 'CDF',
    payments: []
  });
  creditZones.push(zone);
  const saved = saveCreditZones();
  if (saved) {
    void creditDbPut('credit_sales', zone);
    void registerCreditSaleOnServer(zone);
  }
  return saved;
}
let currentSales = [];
let currentInvoices = [];
let pendingRemoval = null;
let pendingSaleStockIntake = null;
let productsLoadRequestId = 0;
let salesLoadRequestId = 0;
let invoicesLoadRequestId = 0;

const productCurrencyControl = createCurrencyFieldController({
  field: productPriceCurrencyField,
  input: productUnitPriceInput,
  labelTextElement: productUnitPriceLabel,
  baseLabel: 'Prix de référence',
  badge: productCurrencyBadge,
  picker: productCurrencyPicker,
  onChange: () => syncProductEntryMode()
});
const saleCurrencyControl = createCurrencyFieldController({
  field: salePriceCurrencyField,
  input: saleUnitPriceInput,
  labelTextElement: saleUnitPriceLabel,
  baseLabel: 'Prix unitaire de la vente',
  badge: saleCurrencyBadge,
  picker: saleCurrencyPicker,
  onChange: () => renderSaleEstimate()
});

const today = new Date();
const todayValue = toDateInputValue(today);
const todayCalendarDate = formatCalendarDate(today);
salesStartInput.value = todayCalendarDate;
salesEndInput.value = todayCalendarDate;
salesStartPicker.value = todayValue;
salesEndPicker.value = todayValue;
let activeSalesRange = dateSalesRange(todayCalendarDate, todayCalendarDate);
let currentFinanceExpenses = [];
let currentExchangeRate = null;
let currentFinancePeriodDates = null;
financeStartInput.value = todayCalendarDate;
financeEndInput.value = todayCalendarDate;
financeStartPicker.value = todayValue;
financeEndPicker.value = todayValue;
let activeFinanceRange = dateSalesRange(todayCalendarDate, todayCalendarDate);
expenseDateStartInput.value = todayCalendarDate;
expenseDateEndInput.value = todayCalendarDate;
expenseDateStartPicker.value = todayValue;
expenseDateEndPicker.value = todayValue;

openDashboardButton?.addEventListener('click', () => {
  const show = dashboardStrip.hidden;
  dashboardStrip.hidden = !show;
  openDashboardButton.setAttribute('aria-expanded', String(show));
  if (show) renderDashboard();
});

for (const [button, dialog] of [
  [openStockEntryButton, stockEntryDialog],
  [openInventoryButton, inventoryDialog],
  [openTrashButton, inventoryDialog],
  [openRestockButton, restockDialog],
  [openInvoiceManagementButton, invoiceManagementDialog],
  [openUserAdminButton, userAdminDialog],
  [openMessagingButton, messagingDialog]
]) {
  button.addEventListener('click', () => {
    if (!button.hidden && !dialog.open) dialog.showModal();
    if (dialog === messagingDialog) messaging?.refresh();
    if (button === openInvoiceManagementButton) void loadInvoiceManagement();
    if (button === openInventoryButton) {
      inventoryList.hidden = false;
      inventoryTrash.hidden = true;
      showMessage(trashMessage, '');
    }
  });
}
const modalDialogs = [...workspaceDialogs, sessionLockDialog];

function syncDialogScrollLock() {
  const hasOpenDialog = modalDialogs.some((dialog) => dialog.open);
  document.documentElement.classList.toggle('has-open-dialog', hasOpenDialog);
}

const dialogOpenObserver = new MutationObserver((records) => {
  for (const record of records) {
    const dialog = record.target;
    if (dialog.open && dialog.id && dialog !== sessionLockDialog) {
      sessionStorage.setItem(`bs_active_dialog:${organisationKey}:${companyKey}`, dialog.id);
    }
  }
  syncDialogScrollLock();
});

for (const dialog of modalDialogs) {
  dialogOpenObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  dialog.addEventListener('close', () => {
    syncDialogScrollLock();
    if (dialog !== sessionLockDialog && !workspaceDialogs.some((item) => item.open)) {
      sessionStorage.removeItem(`bs_active_dialog:${organisationKey}:${companyKey}`);
    }
  });
  dialog.addEventListener('wheel', (event) => {
    if (event.target === dialog) event.preventDefault();
  }, { passive: false });
  dialog.addEventListener('touchmove', (event) => {
    if (event.target === dialog) event.preventDefault();
  }, { passive: false });
}
sessionLockDialog.addEventListener('cancel', (event) => event.preventDefault());

for (const dialog of workspaceDialogs) {
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (dialog === deleteReasonDialog && deleteReasonSubmitButton.disabled) return;
      dialog.close();
    }
  });
}
document.querySelectorAll('[data-dialog-close]').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

openTrashButton.addEventListener('click', () => {
  if (!can('manage_trash')) return;
  inventoryList.hidden = true;
  inventoryTrash.hidden = false;
  void loadInventoryTrash();
});
backToInventoryButton.addEventListener('click', () => {
  inventoryTrash.hidden = true;
  inventoryList.hidden = false;
  showMessage(trashMessage, '');
});

let workspaceState = 'closed';

function setWorkspaceMenuOpen(state) {
  state = state || 'closed';
  workspaceState = state;
  if (state === 'closed') {
    workspaceActions.hidden = true;
    workspaceMenuSlot?.append(workspaceMenuToggle);
    workspaceMenuToggle.setAttribute('aria-expanded', 'false');
    workspaceMenuToggle.setAttribute('aria-label', 'Afficher le menu');
    inventoryPanel.classList.remove('sidebar-collapsed', 'sidebar-expanded');
  } else if (state === 'expanded') {
    workspaceActions.hidden = false;
    sidebarToggleSlot?.append(workspaceMenuToggle);
    workspaceMenuToggle.setAttribute('aria-expanded', 'true');
    workspaceMenuToggle.setAttribute('aria-label', 'Fermer le menu');
    inventoryPanel.classList.remove('sidebar-collapsed');
    inventoryPanel.classList.add('sidebar-expanded');
  } else if (state === 'collapsed') {
    workspaceActions.hidden = false;
    sidebarToggleSlot?.append(workspaceMenuToggle);
    workspaceMenuToggle.setAttribute('aria-expanded', 'true');
    workspaceMenuToggle.setAttribute('aria-label', '�tendre le menu');
    inventoryPanel.classList.remove('sidebar-expanded');
    inventoryPanel.classList.add('sidebar-collapsed');
  }
}
workspaceMenuToggle.addEventListener('click', () => {
  if (workspaceState === 'closed') setWorkspaceMenuOpen('expanded');
  else setWorkspaceMenuOpen('closed');
});
workspaceActions.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button && button !== workspaceMenuToggle) setWorkspaceMenuOpen('closed');
});
document.addEventListener('click', (event) => {
  if (sessionLocked) return;
  if (workspaceState !== 'closed' && !event.target.closest('.workspace-menu, .workspace-actions')) setWorkspaceMenuOpen('closed');
});
document.addEventListener('keydown', (event) => {
  if (sessionLocked) return;
  if (event.key === 'Escape' && workspaceState !== 'closed') {
    setWorkspaceMenuOpen('closed');
    workspaceMenuToggle.focus();
  }
});

openRestockButton.addEventListener('click', () => {
  if (!profile) return;
  void loadRestockProducts();
});

openFinanceButton.addEventListener('click', () => {
  if (!can('manage_finance')) return;
  financeSellerInput.value = '';
  financeProductInput.value = '';
  financeFilterRows.replaceChildren();
  financeFilterResult.textContent = '';
  financeFilterTotal.textContent = '';
  financeRangeForm.hidden = true;
  financeDateToggleButton?.setAttribute('aria-expanded', 'false');
  financeStartInput.value = todayCalendarDate;
  financeEndInput.value = todayCalendarDate;
  financeStartPicker.value = todayValue;
  financeEndPicker.value = todayValue;
  activeFinanceRange = dateSalesRange(todayCalendarDate, todayCalendarDate);
  void loadFinance();
  financeDialog.showModal();
});

financeDateToggleButton?.addEventListener('click', () => {
  const isOpening = financeRangeForm.hidden;
  financeRangeForm.hidden = !isOpening;
  financeDateToggleButton.setAttribute('aria-expanded', String(isOpening));
  if (isOpening) financeStartInput.focus();
});

async function applyFinanceRange() {
  const range = dateSalesRange(financeStartInput.value, financeEndInput.value);
  if (!range) return false;
  activeFinanceRange = range;
  if (await loadFinance(range)) {
    financeRangeForm.hidden = true;
    financeDateToggleButton?.setAttribute('aria-expanded', 'false');
    return true;
  }
  return false;
}

for (const [textInput, datePicker] of [
  [financeStartInput, financeStartPicker],
  [financeEndInput, financeEndPicker]
]) {
  textInput.addEventListener('input', () => {
    const date = parseDateInput(textInput.value);
    datePicker.value = date ? toDateInputValue(date) : '';
    void applyFinanceRange();
  });
  datePicker.addEventListener('change', () => {
    const [year, month, day] = datePicker.value.split('-').map(Number);
    textInput.value = year && month && day
      ? formatCalendarDate(new Date(year, month - 1, day))
      : '';
    void applyFinanceRange();
  });
}

for (const field of document.querySelectorAll('.sales-date-field')) {
  const picker = field.querySelector('.sales-date-picker');
  field.addEventListener('click', (event) => {
    const rect = field.getBoundingClientRect();
    if (event.clientX < rect.right - 56) return;
    try { picker.showPicker(); } catch { }
  });
}

financeRangeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!dateSalesRange(financeStartInput.value, financeEndInput.value)) {
    showMessage(financeMessage, 'Choisissez des dates valides et vérifiez que la date de début ne dépasse pas la date de fin.', true);
    return;
  }
  await applyFinanceRange();
});

financeOptionsButton.addEventListener('click', () => {
  financeAdvancedDialog.showModal();
});

financeStockEstimateButton?.addEventListener('click', () => {
  stockEstimateSearch.value = '';
  renderStockEstimate();
  stockEstimateDialog.showModal();
  stockEstimateSearch.focus();
});
stockEstimateSearch.addEventListener('input', renderStockEstimate);

financeResetButton.addEventListener('click', () => {
  financeSellerInput.value = '';
  financeProductInput.value = '';
  financeFilterRows.replaceChildren();
  financeFilterResult.textContent = '';
  financeFilterTotal.textContent = '';
});

financeApplyFilterButton?.addEventListener('click', () => {
  const seller = financeSellerInput.value.trim();
  const product = financeProductInput.value.trim();
  if (!seller && !product) {
    showMessage(financeMessage, 'Saisissez un vendeur ou un produit.', true);
    return;
  }
  void runFinanceFilter(seller, product);
});

restockAddCustomButton.addEventListener('click', () => {
  addCustomRestockRow();
});

restockSelectAll.addEventListener('change', () => {
  const checkboxes = restockRows.querySelectorAll('input[type="checkbox"][data-product-id]');
  checkboxes.forEach((cb) => { cb.checked = restockSelectAll.checked; });
});

restockPrintButton.addEventListener('click', () => {
  printRestockSelection();
});

restockHistoryButton.addEventListener('click', () => {
  restockPanel.hidden = true;
  restockHistoryView.hidden = false;
  restockHistoryDate.value = '';
  restockHistoryRows.replaceChildren();
  restockHistoryEmpty.hidden = true;
  showMessage(restockHistoryMessage, '');
});

restockHistoryBackButton.addEventListener('click', () => {
  restockHistoryView.hidden = true;
  restockPanel.hidden = false;
});

restockHistoryDate.addEventListener('change', () => {
  const dateValue = restockHistoryDate.value;
  if (!dateValue) return;
  const history = readLocalStorageArray(RESTOCK_HISTORY_STORAGE_KEY);
  const filtered = history.filter((item) => item.date === dateValue);
  restockHistoryRows.replaceChildren();
  if (filtered.length === 0) {
    restockHistoryEmpty.hidden = false;
    showMessage(restockHistoryMessage, '');
    return;
  }
  restockHistoryEmpty.hidden = true;
  for (const item of filtered) {
    const row = document.createElement('tr');
    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? formatDateOnly(item.date) : item.date;
    addCell(row, item.time ? `${displayDate} à ${item.time}` : displayDate);
    addCell(row, item.company);
    addCell(row, item.article);
    addCell(row, item.quantity);
    addCell(row, item.user);
    restockHistoryRows.append(row);
  }
  showMessage(restockHistoryMessage, `${filtered.length} ravitaillement(s) trouvé(s) pour le ${dateValue}.`);
});

restockDialog.addEventListener('toggle', () => {
  if (restockDialog.open) {
    restockHistoryView.hidden = true;
    restockPanel.hidden = false;
  }
});

restockRows.addEventListener('input', (event) => {
  if (event.target.matches('input[type="number"][data-restock-qty]')) {
    const row = event.target.closest('tr');
    const checkbox = row?.querySelector('input[type="checkbox"][data-product-id]');
    if (checkbox) checkbox.checked = true;
  }
});

restockRows.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action="remove-restock"]');
  if (!button) return;
  const row = button.closest('tr');
  row.remove();
  updateRestockEmptyState();
});

deleteReasonDialog.addEventListener('close', () => {
  pendingRemoval = null;
  deleteReasonForm.reset();
  deleteReasonTitle.textContent = 'Confirmer la suppression';
  deleteReasonSubmitButton.textContent = 'Supprimer';
  deleteReasonSubmitButton.disabled = false;
  deleteReasonDialog.querySelectorAll('[data-dialog-close]').forEach((button) => {
    button.disabled = false;
  });
  showMessage(deleteReasonMessage, '');
});

const refreshButton = document.querySelector('#refresh-button');
refreshButton?.addEventListener('click', async () => {
  if (!profile) return;
  refreshButton.disabled = true;
  showMessage(inventoryMessage, 'Actualisation en cours…');
  await Promise.all([loadProducts(), loadSales()]);
  if (can('manage_invoices')) await loadInvoiceManagement();
  showMessage(inventoryMessage, 'Données actualisées.');
  refreshButton.disabled = false;
});

companySelect.value = companyKey;
loginCompanySelect.value = '';
if (offlineResumeButton) offlineResumeButton.hidden = true;
syncCompanyDisplay();
populatePermissionOptions();
productForm.hidden = true;
saleForm.hidden = true;

if (SUPABASE_URL.includes('YOUR_PROJECT_ID') || SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_')) {
  setupMessage.hidden = false;
  setupMessage.textContent = 'Supabase n’est pas encore configuré. Ajoutez l’URL du projet et la clé publishable dans supabase-config.js.';
  loginSubmitButton.disabled = true;
} else {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { fetch: loadingFetch },
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: true,
      storage: window.sessionStorage
    }
  });
  window.supabase = supabase;
  initialize();
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await authenticate(loginForm, loginSubmitButton, loginMessage, 'Connexion en cours…');
});

sessionRenewalForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await authenticate(sessionRenewalForm, sessionRenewalButton, sessionRenewalMessage, 'Vérification des identifiants…');
});

offlineResumeButton?.addEventListener('click', () => {
  showMessage(loginMessage, 'Saisissez vos identifiants pour accéder à l’espace entreprise.', true);
});

function bindHoldPasswordReveal(button, input) {
  const show = () => {
    if (input.type === 'text') return;
    input.type = 'text';
    button.setAttribute('aria-label', 'Masquer le mot de passe');
    button.setAttribute('aria-pressed', 'true');
  };
  const hide = () => {
    if (input.type === 'password') return;
    input.type = 'password';
    button.setAttribute('aria-label', 'Afficher le mot de passe');
    button.setAttribute('aria-pressed', 'false');
  };
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture?.(event.pointerId);
    show();
  });
  button.addEventListener('pointerup', hide);
  button.addEventListener('pointercancel', hide);
  button.addEventListener('lostpointercapture', hide);
  button.addEventListener('blur', hide);
  window.addEventListener('pointerup', hide);
  button.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      show();
    }
  });
  button.addEventListener('keyup', (event) => {
    if (event.key === ' ' || event.key === 'Enter') hide();
  });
}
bindHoldPasswordReveal(togglePasswordVisibilityButton, passwordInput);
(function bindSessionLockHoldPasswordReveal(button, input, form, dialog) {
  if (!button || !input) return;
  let activePointerId = null;
  const show = () => {
    if (input.type === 'text') return;
    input.type = 'text';
    button.setAttribute('aria-label', 'Masquer le mot de passe');
    button.setAttribute('aria-pressed', 'true');
  };
  const hide = () => {
    activePointerId = null;
    if (input.type === 'password') return;
    input.type = 'password';
    button.setAttribute('aria-label', 'Afficher le mot de passe');
    button.setAttribute('aria-pressed', 'false');
  };
  const isInsideButton = (clientX, clientY) => {
    const rect = button.getBoundingClientRect();
    return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  };
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    activePointerId = event.pointerId;
    show();
  });
  button.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
  button.addEventListener('pointerleave', hide);
  button.addEventListener('pointerup', hide);
  button.addEventListener('pointercancel', hide);
  button.addEventListener('blur', hide);
  window.addEventListener('pointermove', (event) => {
    if (activePointerId !== null && event.pointerId === activePointerId && !isInsideButton(event.clientX, event.clientY)) {
      hide();
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (activePointerId === null || event.pointerId === activePointerId) hide();
  });
  window.addEventListener('pointercancel', (event) => {
    if (activePointerId === null || event.pointerId === activePointerId) hide();
  });
  window.addEventListener('blur', hide);
  button.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      show();
    }
  });
  button.addEventListener('keyup', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      hide();
    }
  });
  form?.addEventListener('submit', hide);
  dialog?.addEventListener('close', hide);
})(toggleRenewalPasswordVisibilityButton, renewalPasswordInput, sessionRenewalForm, sessionLockDialog);
sessionRenewalForm.addEventListener('reset', () => {
  renewalPasswordInput.type = 'password';
  toggleRenewalPasswordVisibilityButton.setAttribute('aria-label', 'Afficher le mot de passe');
  toggleRenewalPasswordVisibilityButton.setAttribute('aria-pressed', 'false');
});
showRenewalPasswordResetButton.addEventListener('click', () => {
  if (sessionLockDialog.open) sessionLockDialog.close();
  showLogin();
  loginPanel.hidden = true;
  passwordResetPanel.hidden = false;
  showMessage(passwordResetMessage, '');
});
loginForm.addEventListener('reset', () => {
  passwordInput.type = 'password';
  togglePasswordVisibilityButton.setAttribute('aria-label', 'Afficher le mot de passe');
  togglePasswordVisibilityButton.setAttribute('aria-pressed', 'false');
  if (showPasswordResetButton) showPasswordResetButton.hidden = true;
});

showPasswordResetButton.addEventListener('click', () => {
  loginPanel.hidden = true;
  passwordResetPanel.hidden = false;
  showMessage(passwordResetMessage, '');

});

backToLoginButton.addEventListener('click', () => {
  passwordResetPanel.hidden = true;
  loginPanel.hidden = false;
  showMessage(passwordResetMessage, '');
});

passwordResetForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(passwordResetForm);
  const email = String(formData.get('email')).trim();
  passwordResetSubmitButton.disabled = true;
  showMessage(passwordResetMessage, 'Envoi de la demande à l’administrateur…');
  try {
    const res = await withLoading('Envoi de la demande…', () => fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: "BS GROUP",
        template_id: "template_lhesqn1",
        user_id: "Nq0YSbj2WGZWCY9Ri",
        template_params: {
          from_name: email,
          to_email: "joelbaumasaleh@gmail.com",
          subject: "Demande de réinitialisation de mot de passe",
          message: `Bonjour Admin Joel,\n\nL’utilisateur ${email} demande la réinitialisation de son compte.\nMerci de traiter sa demande depuis la gestion des utilisateurs.`
        }
      })
    }));
    if (!res.ok) throw new Error(`Le service e-mail a répondu avec le statut ${res.status}.`);
    passwordResetForm.reset();
    showMessage(passwordResetMessage, 'Votre demande a été envoyée à l’administrateur. Il pourra réinitialiser votre mot de passe depuis la gestion des utilisateurs.');
  } catch (error) {
    showMessage(passwordResetMessage, `La demande n’a pas pu être envoyée : ${error instanceof Error ? error.message : 'erreur inconnue'}. Réessayez ou contactez l’administrateur.`, true);
  } finally {
    passwordResetSubmitButton.disabled = false;
  }
});
passwordSetupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(passwordSetupForm);
  const password = String(formData.get('password'));
  const confirmation = String(formData.get('password_confirmation'));
  if (password.length < 8) {
    showMessage(passwordSetupMessage, 'Le mot de passe doit contenir au moins 8 caractères.', true);
    return;
  }
  if (password !== confirmation) {
    showMessage(passwordSetupMessage, 'Les deux mots de passe ne correspondent pas.', true);
    return;
  }

  passwordSetupSubmitButton.disabled = true;
  showMessage(passwordSetupMessage, 'Enregistrement du mot de passe…');
  const { data, error } = await supabase.auth.updateUser({ password });
  passwordSetupSubmitButton.disabled = false;
  if (error || !data.user) {
    showMessage(passwordSetupMessage, error ? friendlyError(error) : 'Impossible de mettre à jour le mot de passe.', true);
    return;
  }

  inviteFlow = false;
  passwordSetupForm.reset();
  window.history.replaceState({}, document.title, window.location.pathname);
  showMessage(passwordSetupMessage, 'Mot de passe enregistré. Ouverture de votre espace…');
  await showInventory(data.user.id);
});

async function logoutToOrganisationLogin() {
  redirectingAfterLogout = true;
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) {
        const message = String(error.message || '').toLowerCase();
        if (!message.includes('refresh token')) throw error;
      }
    }
  } catch (error) {
    const message = String(error?.message || error || '').toLowerCase();
    if (!message.includes('refresh token')) {
      redirectingAfterLogout = false;
      showMessage(inventoryMessage, friendlyError(error), true);
      showMessage(sessionRenewalMessage, friendlyError(error), true);
      return;
    }
  }
  clearPersistedSession();
  localStorage.removeItem('bs_organisation');
  localStorage.removeItem('bs_sous_compagnie');
  window.location.replace(organisationKey === 'bs-team' ? 'bs-team-login.html?org=bs-team' : 'stock.html?org=bs-group');
}

document.querySelector('#logout-button').addEventListener('click', logoutToOrganisationLogin);
document.querySelector('#session-lock-logout-button').addEventListener('click', logoutToOrganisationLogin);

companySelect.addEventListener('change', async () => {
  if (!can('switch_company') || !companies[companySelect.value]) return;
  if (profile && !isAdminRole(profile.role) && companySelect.value !== profile.company) {
    companySelect.value = companyKey;
    return;
  }
  companyKey = companySelect.value;
  if (organisationKey === 'bs-team') {
    const companyName = companies[companyKey]?.name;
    if (companyName) localStorage.setItem('bs_sous_compagnie', companyName);
  }
  syncCompanyDisplay();
  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  messaging?.start(companyKey, company?.name, activeUserId, displayName);
  cancelEdit();
  clearSaleCart();
  resetSaleForm();
  clearPendingSaleStockIntake();
  await Promise.all([loadProducts(), loadSales()]);
});

inviteUserForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(inviteUserForm);
  const email = String(formData.get('email')).trim();
  const company = normalizeCompany(String(formData.get('company')));
  const role = normalizeRole(String(formData.get('role')));
  inviteSubmitButton.disabled = true;
  showMessage(inviteMessage, 'Envoi de l’invitation…');

  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: {
      email,
      first_name: String(formData.get('first_name')).trim(),
      last_name: String(formData.get('last_name')).trim(),
      company,
      role,
      permissions: readPermissionValues(inviteUserForm)
    }
  });

  inviteSubmitButton.disabled = false;
  if (error || data?.error) {
    showMessage(inviteMessage, data?.error || await inviteUserErrorMessage(data, error), true);
    return;
  }

  inviteUserForm.reset();
  setPermissionValues(inviteUserForm, {}, normalizeRole(inviteRoleSelect?.value || 'manager'));
  showMessage(inviteMessage, `Invitation envoyée à ${email}.`);
});

inviteRoleSelect?.addEventListener('change', () => {
  setPermissionValues(inviteUserForm, {}, normalizeRole(inviteRoleSelect.value));
});

managedUsersSearch.addEventListener('input', renderManagedUsers);
managedUsersRows.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-user-action]');
  if (!button) return;
  const user = managedUsers.find((item) => item.id === button.dataset.userId);
  if (!user) return;

  if (button.dataset.userAction === 'edit') {
    selectedManagedUser = user;
    userEditForm.querySelector('[name="email"]').value = user.email;
    userEditForm.querySelector('[name="first_name"]').value = user.first_name;
    userEditForm.querySelector('[name="last_name"]').value = user.last_name;
    editUserRole.value = user.role;
    await hydrateCompanies([user.company]);
    populateCompanySelect(editUserCompany, {
      blankLabel: 'Sélectionnez l’emplacement',
      selected: user.company || '',
      filter: companyDirectoryFilter
    });
    editUserCompany.value = companies[user.company] ? user.company : '';
    setPermissionValues(userEditForm, user.permissions || {}, user.role);
    syncManagedUserLocationField();
    managedUsersListPanel.hidden = true;
    inviteUserForm.hidden = true;
    userPasswordPanel.hidden = true;
    userEditPanel.hidden = false;
    return;
  }

  if (button.dataset.userAction === 'reset') {
    selectedManagedUser = user;
    userPasswordTarget.textContent = `${user.first_name} ${user.last_name} · ${user.email}`;
    userPasswordForm.reset();
    syncPasswordResetMethod();
    managedUsersListPanel.hidden = true;
    inviteUserForm.hidden = true;
    userEditPanel.hidden = true;
    showMessage(userPasswordMessage, '');
    userPasswordPanel.hidden = false;
    return;
  }

  if (button.dataset.userAction === 'status') {
    const active = !user.active;
    const confirmation = active
      ? `Réactiver le compte de ${user.first_name} ${user.last_name} ?`
      : `Désactiver le compte de ${user.first_name} ${user.last_name} ?`;
    if (!window.confirm(confirmation)) return;
    button.disabled = true;
    showMessage(managedUsersMessage, active ? 'Réactivation du compte…' : 'Désactivation du compte…');
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: { action: 'status', user_id: user.id, active }
    });
    if (error || data?.error) {
      showMessage(managedUsersMessage, await manageUsersErrorMessage(data, error), true);
      button.disabled = false;
      return;
    }
    showMessage(managedUsersMessage, active ? 'Compte réactivé.' : 'Compte désactivé.');
    await refreshManagedUsers();
  }
});

userEditCancelButton.addEventListener('click', returnToManagedUserList);
editUserRole.addEventListener('change', () => {
  setPermissionValues(userEditForm, {}, normalizeRole(editUserRole.value));
  syncManagedUserLocationField();
});
userEditForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!selectedManagedUser) return;
  userEditSaveButton.disabled = true;
  showMessage(managedUsersMessage, 'Enregistrement des modifications…');
  const formData = new FormData(userEditForm);
  const { data, error } = await supabase.functions.invoke('manage-users', {
    body: {
      action: 'update',
      user_id: selectedManagedUser.id,
      email: String(formData.get('email')).trim(),
      first_name: String(formData.get('first_name')).trim(),
      last_name: String(formData.get('last_name')).trim(),
      company: String(formData.get('company') || ''),
      role: String(formData.get('role')),
      permissions: readPermissionValues(userEditForm)
    }
  });
  userEditSaveButton.disabled = false;
  if (error || data?.error) {
    showMessage(managedUsersMessage, await manageUsersErrorMessage(data, error), true);
    return;
  }
  showMessage(managedUsersMessage, 'Profil utilisateur mis à jour.');
  await refreshManagedUsers();
  returnToManagedUserList();
});

userEditResetPasswordButton.addEventListener('click', () => {
  if (!selectedManagedUser) return;
  userPasswordTarget.textContent = `${selectedManagedUser.first_name} ${selectedManagedUser.last_name} · ${selectedManagedUser.email}`;
  userPasswordForm.reset();
  syncPasswordResetMethod();
  userEditPanel.hidden = true;
  showMessage(userPasswordMessage, '');
  userPasswordPanel.hidden = false;
});

userPasswordCancelButton.addEventListener('click', returnToManagedUserList);
userPasswordForm.querySelectorAll('[name="reset_method"]').forEach((input) => {
  input.addEventListener('change', syncPasswordResetMethod);
});
userPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!selectedManagedUser) return;
  const password = managedNewPassword.value;
  if (password.length < 8) {
    showMessage(userPasswordMessage, 'Le mot de passe doit contenir au moins 8 caractères.', true);
    return;
  }
  if (password !== managedConfirmPassword.value) {
    showMessage(userPasswordMessage, 'Les deux mots de passe ne correspondent pas.', true);
    return;
  }

  userPasswordSubmitButton.disabled = true;
  showMessage(userPasswordMessage, 'Mise à jour du mot de passe…');
  const { data, error } = await supabase.functions.invoke('manage-users', {
    body: { action: 'set-password', user_id: selectedManagedUser.id, password }
  });
  userPasswordSubmitButton.disabled = false;
  if (error || data?.error) {
    showMessage(userPasswordMessage, await manageUsersErrorMessage(data, error), true);
    return;
  }
  userPasswordForm.reset();
  syncPasswordResetMethod();
  showMessage(userPasswordMessage, 'Mot de passe modifié avec succès.');
});

userPasswordEmailButton.addEventListener('click', async () => {
  if (!selectedManagedUser) return;
  userPasswordEmailButton.disabled = true;
  showMessage(userPasswordMessage, 'Envoi du lien de réinitialisation…');
  const { data, error } = await supabase.functions.invoke('manage-users', {
    body: { action: 'send-reset', user_id: selectedManagedUser.id }
  });
  userPasswordEmailButton.disabled = false;
  if (error || data?.error) {
    showMessage(userPasswordMessage, await manageUsersErrorMessage(data, error), true);
    return;
  }
  showMessage(userPasswordMessage, `Lien de réinitialisation envoyé à ${selectedManagedUser.email}.`);
});

cancelEditButton.addEventListener('click', cancelEdit);

productForm.addEventListener('input', syncProductEntryMode);
stockIntakeAddButton.addEventListener('click', prefillProductFormFromSale);
async function resolveBsTeamCompanyKey(profileData = profile) {
  if (organisationKey !== 'bs-team') return null;
  let sousCompagnieId = profileData?.sous_compagnie_id || null;
  if (!sousCompagnieId) {
    const scName = localStorage.getItem('bs_sous_compagnie');
    if (scName) {
      const { data: sc } = await supabase
        .from('sous_compagnies')
        .select('id')
        .ilike('nom', scName)
        .maybeSingle();
      sousCompagnieId = sc?.id || null;
    }
  }
  if (!sousCompagnieId) return null;
  const cachedKey = Object.entries(companies)
    .find(([, value]) => value.sousCompagnieId === sousCompagnieId)?.[0];
  if (cachedKey) return cachedKey;
  const { data } = await supabase
    .from('companies')
    .select('company_key')
    .eq('sous_compagnie_id', sousCompagnieId)
    .eq('actif', true)
    .limit(1);
  return data?.[0]?.company_key || null;
}

async function getMySousCompagnieId() {
  if (isAdminRole(profile?.role) && organisationKey !== 'bs-team') return null;
  if (profile && !isAdminRole(profile.role)) return profile.sous_compagnie_id || companies[companyKey]?.sousCompagnieId || null;
  const key = await resolveBsTeamCompanyKey();
  return key ? (companies[key]?.sousCompagnieId || null) : null;
}

async function applyCompanyScope(query, companyValue) {
  const key = companyValue || companyKey;
  if (!key) return query.eq('company', '__aucune__');
  return query.eq('company', key);
}

productForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const existingProduct = editingProductId ? null : findMatchingProduct();
  if (existingProduct) {
    const quantity = Number(productQuantityInput.value);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      showMessage(inventoryMessage, 'La quantité entrée doit être un nombre entier supérieur à zéro.', true);
      return;
    }

    productSubmitButton.disabled = true;
    showMessage(inventoryMessage, 'Mise à jour de la quantité en stock…');
    const { error } = await safeRpc('add_inventory_stock', {
      p_inventory_id: existingProduct.id,
      p_quantity: quantity
    });
    if (error) {
      const fallbackError = await fallbackAddInventoryStock(existingProduct, quantity, error);
      if (fallbackError) {
        syncProductEntryMode();
        showMessage(inventoryMessage, friendlyError(fallbackError), true);
        return;
      }
    }

    productForm.reset();
    productCurrencyControl.setCurrency('CDF');
    await finishStockEntry(existingProduct.name, `${quantity} ${existingProduct.unit} ajouté(s) à « ${existingProduct.name} ».`);
    return;
  }

  const formData = new FormData(productForm);
  const productData = {
    name: String(formData.get('name')).trim(),
    sku: String(formData.get('sku')).trim(),
    quantity: Number(formData.get('quantity')),
    unit: String(formData.get('unit')).trim(),
    unit_price: Number(formData.get('unit_price')),
    price_currency: productCurrencyControl.getCurrency(),
    threshold: Number(formData.get('threshold')),
    batch: String(formData.get('batch')).trim(),
    expiry: String(formData.get('expiry')) || null,
    expiry_alert_months: Number(formData.get('expiry_alert_months'))
  };
  const sousCompagnieId = editingProductId ? null : await getMySousCompagnieId();
  const { error } = editingProductId
    ? await withSessionRetry(() => supabase.from('inventory').update(productData).eq('id', editingProductId).eq('company', companyKey))
    : await withSessionRetry(() => supabase.from('inventory').insert({ ...productData, company: companyKey, sous_compagnie_id: sousCompagnieId }));
  if (error) {
    const fallbackError = editingProductId ? null : await fallbackInsertInventory(productData, error);
    if (fallbackError) {
      showMessage(inventoryMessage, friendlyError(fallbackError), true);
      return;
    }
    if (editingProductId) {
      showMessage(inventoryMessage, friendlyError(error), true);
      return;
    }
  }
  cancelEdit();
  await finishStockEntry(productData.name, 'Article ajouté au stock.');
});

saleProductInput.addEventListener('input', () => {
  refreshProductSuggestions(saleProductInput, saleProductSuggestions, { inStockOnly: true });
  saleInjectStockButton.hidden = true;
  if (pendingSaleStockIntake && normalizeProductName(saleProductInput.value) !== normalizeProductName(pendingSaleStockIntake.name)) {
    clearPendingSaleStockIntake();
  }
  const product = findSaleProduct();
  saleUnitPriceInput.value = product ? String(Number(product.unit_price || 0)) : '';
  saleCurrencyControl.setCurrency(product?.price_currency || 'CDF');
  showMessage(saleMessage, '');
  renderSaleEstimate();
});
saleQuantityInput.addEventListener('input', () => {
  if (pendingSaleStockIntake) clearPendingSaleStockIntake();
  renderSaleEstimate();
});
saleUnitPriceInput.addEventListener('input', renderSaleEstimate);
saleForm.addEventListener('submit', (event) => {
  event.preventDefault();
  addSaleCartItem();
});
saleAddButton.addEventListener('click', addSaleCartItem);
saleInjectStockButton.addEventListener('click', injectSaleProductToStock);
saleCartRows.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const index = Number(button.dataset.id);
  const action = button.dataset.action;
  if (action === 'remove-sale') {
    saleCart.splice(index, 1);
    if (editingCartIndex === index) editingCartIndex = null;
    renderSaleCart();
    showMessage(saleMessage, '');
  } else if (action === 'edit-sale-cart') {
    editingCartIndex = index;
    renderSaleCart();
    saleCartRows.querySelector(`input[data-cart-qty="${index}"]`)?.focus();
  } else if (action === 'cancel-sale-cart') {
    editingCartIndex = null;
    renderSaleCart();
  } else if (action === 'save-sale-cart') {
    const qtyInput = saleCartRows.querySelector(`input[data-cart-qty="${index}"]`);
    const priceInput = saleCartRows.querySelector(`input[data-cart-price="${index}"]`);
    const quantity = Number(qtyInput?.value);
    const unitPrice = Number(priceInput?.value);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      showMessage(saleMessage, 'La quantité doit être un nombre entier supérieur à zéro.', true);
      qtyInput?.focus();
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      showMessage(saleMessage, 'Le prix unitaire doit être un nombre positif ou zéro.', true);
      priceInput?.focus();
      return;
    }
    saleCart[index].quantity = quantity;
    saleCart[index].unitPrice = unitPrice;
    editingCartIndex = null;
    renderSaleCart();
    showMessage(saleMessage, `« ${saleCart[index].name} » mis à jour.`);
  } else if (action === 'credit-sale-cart') {
    creditCartIndex = index;
    const item = saleCart[index];
    creditSaleProductSummary.textContent = `${item.name} · ${item.quantity} ${item.unit} · ${formatMoney(item.unitPrice * item.quantity, item.currency)}`;
    creditSaleForm.reset();
    showMessage(creditSaleMessage, '');
    creditSaleDialog.showModal();
    creditClientNameInput.focus();
  }
});

creditSaleForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const item = saleCart[creditCartIndex];
  if (!item) return;
  const clientName = creditClientNameInput.value.trim();
  if (!clientName) {
    showMessage(creditSaleMessage, 'Le nom du client est obligatoire.', true);
    creditClientNameInput.focus();
    return;
  }
  const clientPhone = creditClientPhoneInput.value.trim();
  item.credit = true;
  item.clientName = clientName;
  item.clientPhone = clientPhone;
  if (editingCartIndex === creditCartIndex) editingCartIndex = null;
  creditCartIndex = null;
  creditSaleDialog.close();
  renderSaleCart();
  showMessage(saleMessage, `« ${item.name} » validé à crédit pour ${clientName}.`);
});

openCreditSalesButton.addEventListener('click', () => {
  if (!profile) return;
  renderCreditZones();
  showMessage(creditSalesMessage, '');
  creditSalesDialog.showModal();
});

function resetExpenseForm() {
  expenseForm.reset();
  expenseForm.elements.currency.value = 'USD';
  expenseDateInput.value = currentLubumbashiDate();
  showMessage(expenseFormMessage, '');
}

function readExpenseForm() {
  const motif = String(expenseForm.elements.motif.value || '').trim();
  const amount = Number(expenseForm.elements.amount.value);
  const currency = String(expenseForm.elements.currency.value || 'USD');
  const expenseDate = String(expenseForm.elements.expense_date.value || '');

  if (!motif) {
    showMessage(expenseFormMessage, 'Indiquez le motif de la dépense.', true);
    return null;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage(expenseFormMessage, 'Le montant doit être supérieur à 0.', true);
    return null;
  }
  if (currency !== 'USD' && currency !== 'CDF') {
    showMessage(expenseFormMessage, 'Choisissez une devise valide (USD ou CDF).', true);
    return null;
  }
  if (!expenseDate) {
    showMessage(expenseFormMessage, 'Indiquez la date de la dépense.', true);
    return null;
  }

  return {
    company: companyKey,
    motif,
    amount: roundMoney(amount),
    currency,
    expense_date: expenseDate
  };
}

function renderPendingExpenses() {
  expensesPendingRows.replaceChildren();
  showMessage(expensesPendingMessage, '');
  if (pendingExpenses.length === 0) {
    expensesPendingTotal.textContent = '';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const [index, item] of pendingExpenses.entries()) {
    const row = document.createElement('div');
    row.className = 'expense-row';
    row.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--white); border: 1px solid var(--line); border-radius: 4px;';

    const info = document.createElement('div');
    const amount = Number(item.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 });
    info.innerHTML = `<strong>${escapeHtml(item.expense_date)}</strong> — ${escapeHtml(item.motif)} : <strong>${amount} ${escapeHtml(item.currency)}</strong>`;
    row.append(info);

    const removeButton = document.createElement('button');
    removeButton.className = 'quiet-button';
    removeButton.type = 'button';
    removeButton.textContent = 'Retirer';
    removeButton.addEventListener('click', () => {
      pendingExpenses.splice(index, 1);
      renderPendingExpenses();
    });
    row.append(removeButton);
    frag.append(row);
  }
  expensesPendingRows.append(frag);

  const totals = { USD: 0, CDF: 0 };
  for (const item of pendingExpenses) {
    if (totals[item.currency] !== undefined) totals[item.currency] += Number(item.amount || 0);
  }
  const parts = Object.entries(totals)
    .filter(([, total]) => total > 0)
    .map(([currency, total]) => `${total.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} ${currency}`);
  expensesPendingTotal.textContent = parts.length ? `Total en attente : ${parts.join(' · ')}` : '';
}

function expensePeriodRange() {
  const start = parseDateInput(expenseDateStartInput.value);
  const end = parseDateInput(expenseDateEndInput.value);
  if (!start || !end || end < start) return null;
  return { start: toDateInputValue(start), end: toDateInputValue(end) };
}

function companyLogoForCompanyKey(key) {
  return companyLogoFor(companies[key] || (key === companyKey ? company : null));
}

function printExpenseReceipt(item) {
  const logoUrl = companyLogoForCompanyKey(item.company);
  const companyName = companies[item.company]?.name || item.company || '';
  const amount = Number(item.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 });
  const currency = item.currency || 'USD';
  const source = document.createElement('div');
  source.innerHTML = `
    <div style="text-align:center;margin-bottom:20px">
      <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(companyName)}" style="max-height:80px;margin-bottom:10px">
      <h2 style="margin:5px 0">Reçu de dépense</h2>
    </div>
    <p><strong>Entreprise :</strong> ${escapeHtml(companyName)}</p>
    <p><strong>Motif :</strong> ${escapeHtml(item.motif || '')}</p>
    <p><strong>Montant :</strong> ${amount} ${escapeHtml(currency)}</p>
    <p><strong>Date :</strong> ${escapeHtml(item.expense_date || '')}</p>
    <p><strong>Enregistré par :</strong> ${escapeHtml(item.created_by_name || '—')}</p>
  `;
  printDocumentContent(source);
}

for (const [textInput, datePicker] of [
  [expenseDateStartInput, expenseDateStartPicker],
  [expenseDateEndInput, expenseDateEndPicker]
]) {
  textInput.addEventListener('input', () => {
    const date = parseDateInput(textInput.value);
    datePicker.value = date ? toDateInputValue(date) : '';
    void loadCompanyExpenses();
  });
  datePicker.addEventListener('change', () => {
    const [year, month, day] = datePicker.value.split('-').map(Number);
    textInput.value = year && month && day
      ? formatCalendarDate(new Date(year, month - 1, day))
      : '';
    void loadCompanyExpenses();
  });
}

openExpensesButton.addEventListener('click', () => {
  if (!canViewExpenses()) return;
  expenseForm.hidden = !canCreateExpense();
  expensesPendingContainer.hidden = !canCreateExpense();
  if (!expensesDialog.open) {
    resetExpenseForm();
    showMessage(expensesListMessage, '');
    expensesDialog.showModal();
  }
  void loadCompanyExpenses();
});

expenseAddPendingButton.addEventListener('click', () => {
  if (!canCreateExpense()) return;
  const expense = readExpenseForm();
  if (!expense) return;
  pendingExpenses.push(expense);
  resetExpenseForm();
  renderPendingExpenses();
});

async function submitExpenses(event) {
  event.preventDefault();
  if (!canCreateExpense() || !supabase || !companyKey) return;

  let records;
  if (pendingExpenses.length > 0) {
    records = pendingExpenses;
  } else {
    const expense = readExpenseForm();
    if (!expense) return;
    records = [expense];
  }

  expenseSubmitButton.disabled = true;
  showMessage(expenseFormMessage, 'Enregistrement des dépenses…');
  const { error } = await withSessionRetry(() => supabase.from('expenses').insert(records));
  expenseSubmitButton.disabled = false;

  if (error) {
    if (!isAuthError(error)) showMessage(expenseFormMessage, friendlyError(error), true);
    return;
  }

  pendingExpenses = [];
  renderPendingExpenses();
  resetExpenseForm();
  showMessage(expenseFormMessage, 'Dépense(s) enregistrée(s) avec succès.');
  await loadCompanyExpenses();
  void loadFinance();
}

expenseForm.addEventListener('submit', submitExpenses);
expenseSubmitButton.addEventListener('click', submitExpenses);

saleSubmitButton.addEventListener('click', async () => {
  const saleItems = saleCart.map((item) => ({
    inventory_id: item.inventoryId,
    quantity: item.quantity,
    unit_price: item.unitPrice,
    currency: item.currency
  }));
  if (saleItems.length === 0) {
    showMessage(saleMessage, 'Ajoutez au moins un produit à la vente.', true);
    return;
  }

  saleAddButton.disabled = true;
  saleSubmitButton.disabled = true;

  if (!navigator.onLine) {
    const createdAt = new Date().toISOString();
    const pending = getPendingSales();
    pending.push({
      items: saleItems,
      createdAt
    });
    if (!savePendingSales(pending)) {
      saleAddButton.disabled = false;
      saleSubmitButton.disabled = false;
      return;
    }
    archiveCreditZone(saleCart, null, createdAt);
    clearSaleCart();
    resetSaleForm();
    await loadProducts();
    showMessage(saleMessage, '⚠︝ Pas de connexion Internet. Vente enregistrée en attente de synchronisation !');
    return;
  }

  showMessage(saleMessage, 'Enregistrement de la vente…');
  const { data: savedSales, error } = await safeRpc('record_sales', {
    p_items: saleItems
  });
  if (error) {
    // If request failed due to connection issue / timeout, fallback to pending queue
    if (!navigator.onLine || error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
      const createdAt = new Date().toISOString();
      const pending = getPendingSales();
      pending.push({
        items: saleItems,
        createdAt
      });
      if (!savePendingSales(pending)) {
        saleAddButton.disabled = false;
        saleSubmitButton.disabled = false;
        renderSaleCart();
        return;
      }
      archiveCreditZone(saleCart, null, createdAt);
      clearSaleCart();
      resetSaleForm();
      await loadProducts();
      showMessage(saleMessage, '⚠︝ Problème réseau détecté. Vente enregistrée en attente de validation automatique.');
      return;
    }

    saleAddButton.disabled = false;
    renderSaleCart();
    showMessage(saleMessage, friendlySaleError(error), true);
    return;
  }

  archiveCreditZone(saleCart, savedSales?.[0]?.sale_batch_id || null);
  clearSaleCart();
  resetSaleForm();
  const [, salesRefreshed] = await Promise.all([loadProducts(), loadSales()]);
  if (salesRefreshed) showMessage(saleMessage, 'Vente enregistrée et stock mis à jour.');
});
salesFilterButton.addEventListener('click', () => {
  const isOpening = salesRangeForm.hidden;
  salesRangeForm.hidden = !isOpening;
  salesFilterButton.setAttribute('aria-expanded', String(isOpening));
  if (isOpening) salesStartInput.focus();
});
async function applySalesRange() {
  const range = dateSalesRange(salesStartInput.value, salesEndInput.value);
  if (!range) return false;
  activeSalesRange = range;
  if (await loadSales()) {
    salesRangeForm.hidden = true;
    salesFilterButton.setAttribute('aria-expanded', 'false');
    return true;
  }
  return false;
}
for (const [textInput, datePicker] of [
  [salesStartInput, salesStartPicker],
  [salesEndInput, salesEndPicker]
]) {
  textInput.addEventListener('input', () => {
    const date = parseDateInput(textInput.value);
    datePicker.value = date ? toDateInputValue(date) : '';
    void applySalesRange();
  });
  datePicker.addEventListener('change', () => {
    const [year, month, day] = datePicker.value.split('-').map(Number);
    textInput.value = year && month && day
      ? formatCalendarDate(new Date(year, month - 1, day))
      : '';
    void applySalesRange();
  });
}
salesRangeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!dateSalesRange(salesStartInput.value, salesEndInput.value)) {
    showMessage(saleMessage, 'Choisissez des dates valides et vérifiez que la date de début ne dépasse pas la date de fin.', true);
    return;
  }
  await applySalesRange();
});
let previewSummary = null;
let previewFollowing = false;

function hideSaleZonePreview() {
  saleZonePreview.hidden = true;
  saleZonePreview.replaceChildren();
  previewSummary = null;
  previewFollowing = false;
}

function moveSaleZonePreview(clientX, clientY) {
  const gap = 16;
  const previewWidth = saleZonePreview.offsetWidth;
  const previewHeight = saleZonePreview.offsetHeight;
  let left = clientX + gap;
  let top = clientY + gap;
  if (left + previewWidth > window.innerWidth - 8) left = clientX - previewWidth - gap;
  if (top + previewHeight > window.innerHeight - 8) top = clientY - previewHeight - gap;
  saleZonePreview.style.left = `${Math.max(8, left)}px`;
  saleZonePreview.style.top = `${Math.max(8, top)}px`;
}

function showSaleZonePreview(detail, summary, event) {
  const clone = detail.cloneNode(true);
  clone.hidden = false;
  saleZonePreview.replaceChildren(clone);
  saleZonePreview.hidden = false;
  previewSummary = summary;
  previewFollowing = true;
  if (event) moveSaleZonePreview(event.clientX, event.clientY);
}
salesZonesList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.action === 'toggle-sale-zone') {
    const zone = button.closest('.sale-zone');
    const detail = zone?.querySelector('.sale-zone-detail');
    if (!detail) return;
    const willOpen = detail.hidden;
    if (willOpen) {
      salesZonesList.querySelectorAll('.sale-zone > .sale-zone-detail').forEach((item) => { item.hidden = true; });
      salesZonesList.querySelectorAll('.sale-zone > .sale-zone-summary').forEach((item) => { item.setAttribute('aria-expanded', 'false'); });
      hideSaleZonePreview();
    }
    detail.hidden = !willOpen;
    button.setAttribute('aria-expanded', String(willOpen));
    if (!willOpen && previewSummary === button) hideSaleZonePreview();
    return;
  }
  if (button.dataset.action === 'print-invoice') {
    void printInvoice(button.dataset.id);
    return;
  }
  if (button.dataset.action === 'remove-sale' && can('delete_sale')) {
    const sale = currentSales.find((item) => item.id === button.dataset.id);
    if (sale) requestRemoval({
      source: 'sale',
      id: sale.id,
      name: `${sale.item_name} (${sale.quantity})`
    });
  }
});
salesZonesList.addEventListener('mouseover', (event) => {
  const summary = event.target.closest('.sale-zone-summary');
  if (!summary || summary.getAttribute('aria-expanded') === 'true') return;
  const detail = summary.closest('.sale-zone')?.querySelector('.sale-zone-detail');
  if (detail) showSaleZonePreview(detail, summary, event);
});
salesZonesList.addEventListener('mousemove', (event) => {
  if (saleZonePreview.hidden) return;
  if (event.target.closest?.('.sale-zone-preview')) {
    previewFollowing = false;
    return;
  }
  if (previewFollowing && previewSummary?.contains(event.target)) {
    moveSaleZonePreview(event.clientX, event.clientY);
  }
});
salesZonesList.addEventListener('mouseout', (event) => {
  const summary = event.target.closest('.sale-zone-summary');
  const inPreview = event.target.closest('.sale-zone-preview');
  if (inPreview) {
    if (event.relatedTarget && previewSummary?.contains(event.relatedTarget)) return;
    hideSaleZonePreview();
    return;
  }
  if (summary && summary === previewSummary) previewFollowing = false;
});
document.addEventListener('mousemove', (event) => {
  if (saleZonePreview.hidden || previewFollowing) return;
  if (event.target.closest?.('.sale-zone-preview')) return;
  if (previewSummary?.contains(event.target)) return;
  const grace = 32;
  const rect = saleZonePreview.getBoundingClientRect();
  if (event.clientX >= rect.left - grace && event.clientX <= rect.right + grace && event.clientY >= rect.top - grace && event.clientY <= rect.bottom + grace) return;
  const summaryRect = previewSummary?.getBoundingClientRect();
  if (summaryRect && event.clientX >= summaryRect.left - grace && event.clientX <= summaryRect.right + grace && event.clientY >= summaryRect.top - grace && event.clientY <= summaryRect.bottom + grace) return;
  hideSaleZonePreview();
});
invoiceManagementRows.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const invoice = currentInvoices.find((item) => item.sale_batch_id === button.dataset.id);
  if (!invoice) return;
  if (button.dataset.action === 'print-invoice') {
    void printInvoice(invoice.sale_batch_id, invoice.company, invoiceManagementMessage);
    return;
  }
  if (button.dataset.action === 'remove-invoice' && can('delete_invoice')) {
    requestRemoval({
      source: 'invoice',
      id: invoice.sale_batch_id,
      name: `Facture N° ${invoice.invoice_number} — ${companies[invoice.company]?.name || invoice.company}`
    });
  }
});

searchInput.addEventListener('input', renderProducts);

searchInput.addEventListener('input', () => {
  refreshProductSuggestions(searchInput, stockSearchSuggestions);
});

productNameInput.addEventListener('input', () => {
  refreshProductSuggestions(productNameInput, productNameSuggestions);
});

financeProductInput.addEventListener('input', () => {
  refreshProductSuggestions(financeProductInput, financeProductSuggestions);
});

stockRows.addEventListener('click', async (event) => {
  if (!can('edit_stock')) return;
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const product = products.find((item) => item.id === button.dataset.id);
  if (!product) return;

  if (button.dataset.action === 'edit') {
    startEditing(product);
    return;
  }

  if (button.dataset.action === 'remove') {
    requestRemoval({ source: 'inventory', id: product.id, name: product.name });
    return;
  }

  const change = button.dataset.action === 'increase' ? 1 : -1;
  const { error } = await withSessionRetry(() => supabase.from('inventory')
    .update({ quantity: Math.max(0, product.quantity + change) })
    .eq('id', product.id));
  if (error) {
    showMessage(inventoryMessage, friendlyError(error), true);
    return;
  }
  await loadProducts();
});

deleteReasonForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!pendingRemoval) {
    showMessage(deleteReasonMessage, 'Choisissez un élément avant de confirmer son retrait.', true);
    return;
  }

  const reason = deleteReasonInput.value.trim();
  if (!reason) {
    showMessage(deleteReasonMessage, 'Le motif de suppression est obligatoire.', true);
    deleteReasonInput.focus();
    return;
  }

  deleteReasonSubmitButton.disabled = true;
  deleteReasonDialog.querySelectorAll('[data-dialog-close]').forEach((button) => {
    button.disabled = true;
  });
  showMessage(deleteReasonMessage, 'Envoi vers la corbeille…');
  const removal = pendingRemoval;
  const rpcBySource = {
    inventory: ['soft_delete_inventory_item', { p_inventory_id: removal.id, p_reason: reason }],
    sale: ['cancel_sale_line', { p_sale_id: removal.id, p_reason: reason }],
    invoice: ['archive_sales_invoice', { p_sale_batch_id: removal.id, p_reason: reason }]
  };
  const request = rpcBySource[removal.source];
  if (!request) {
    deleteReasonSubmitButton.disabled = false;
    deleteReasonDialog.querySelectorAll('[data-dialog-close]').forEach((button) => {
      button.disabled = false;
    });
    showMessage(deleteReasonMessage, 'La provenance de cet élément est inconnue.', true);
    return;
  }
  const [rpcName, rpcArguments] = request;
  const { error } = await safeRpc(rpcName, rpcArguments);
  if (error) {
    deleteReasonSubmitButton.disabled = false;
    deleteReasonDialog.querySelectorAll('[data-dialog-close]').forEach((button) => {
      button.disabled = false;
    });
    const message = removal.source === 'inventory'
      ? inventoryTrashErrorMessage(error)
      : salesManagementErrorMessage(error);
    showMessage(deleteReasonMessage, message, true);
    return;
  }

  const { source, name } = removal;
  deleteReasonDialog.close();
  if (source === 'inventory') {
    if (await loadProducts()) showMessage(inventoryMessage, `Article « ${name} » déplacé dans la corbeille.`);
    return;
  }
  if (source === 'sale') {
    const refreshed = await Promise.all([loadProducts(), loadSales(), loadInvoiceManagement()]);
    if (refreshed.every(Boolean)) showMessage(saleMessage, `Vente « ${name} » retirée et stock mis à jour.`);
    return;
  }
  const refreshed = await Promise.all([loadSales(), loadInvoiceManagement()]);
  if (refreshed.every(Boolean)) showMessage(invoiceManagementMessage, `${name} déplacée dans la corbeille.`);
});

trashRows.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action="restore"]');
  if (!button) return;
  const restorePermission = button.dataset.source === 'stock'
    ? 'edit_stock'
    : button.dataset.source === 'sale' ? 'restore_sale' : 'restore_invoice';
  if (!can(restorePermission)) return;

  button.disabled = true;
  const restoreBySource = {
    stock: ['restore_inventory_item', { p_inventory_id: button.dataset.id, p_company: companyKey }],
    sale: ['restore_cancelled_sale', { p_sale_id: button.dataset.id, p_company: companyKey }],
    invoice: ['restore_sales_invoice', { p_sale_batch_id: button.dataset.id, p_company: companyKey }]
  };
  const [rpcName, rpcArguments] = restoreBySource[button.dataset.source] || [];
  if (!rpcName) {
    button.disabled = false;
    showMessage(trashMessage, 'La provenance de cet élément est inconnue.', true);
    return;
  }
  const { error } = await supabase.rpc(rpcName, rpcArguments);
  if (error) {
    button.disabled = false;
    const message = button.dataset.source === 'stock'
      ? inventoryTrashErrorMessage(error)
      : salesManagementErrorMessage(error);
    showMessage(trashMessage, message, true);
    return;
  }

  const itemName = button.dataset.name;
  const [trashLoaded, ...viewsLoaded] = await Promise.all([
    loadInventoryTrash(),
    loadProducts(),
    loadSales(),
    loadInvoiceManagement()
  ]);
  if (trashLoaded && viewsLoaded.every(Boolean)) showMessage(trashMessage, `« ${itemName} » restauré.`);
});

async function initialize() {
  const loader = document.createElement('div');
  loader.id = 'app-loader';
  loader.innerHTML = `
    <div class="spinner" aria-hidden="true"></div>
    <p style="margin:0;color:var(--muted);font-size:0.9rem;">V�rification de votre session�</p>
  `;
  document.body.append(loader);
  await loadCompanyDirectory();

  const session = await getValidSession();
  loader.remove();

  const hasAuthMarker = hasExplicitAuth();
  if (session && (hasAuthMarker || inviteFlow)) {
    if (inviteFlow) {
      showPasswordSetup();
    } else if (!hasAuthMarker) {
      await supabase.auth.signOut({ scope: 'local' });
      showLogin();
    } else {
      const { data: sessionProfile, error: profileError } = await withSessionRetry(() => supabase
        .from('profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .maybeSingle());
      if (profileError && isOfflineNetworkError(profileError)) {
        const cached = readOfflineCache(OFFLINE_PROFILE_STORAGE_KEY);
        if (cached && cached.userId === session.user.id) {
          await showInventory(session.user.id);
        } else {
          showMessage(loginMessage, 'Hors-ligne : aucune session locale enregistrée sur cet appareil.', true);
          showLogin();
        }
      } else if (profileError || !sessionProfile) {
        await supabase.auth.signOut({ scope: 'local' });
        sessionStorage.removeItem('bs_authenticated');
        const message = profileError
          ? friendlyError(profileError)
          : 'Aucun rôle n’est attribué à ce compte.';
        showMessage(loginMessage, message, true);
        showLogin();
      } else {
        await showInventory(session.user.id);
      }
    }
  } else {
    sessionStorage.removeItem('bs_authenticated');
    sessionStorage.removeItem('bs_auth_return_url');
    if (session) await supabase.auth.signOut({ scope: 'local' });
    if (organisationKey === 'bs-team') {
      window.location.replace('bs-team-login.html?org=bs-team');
      return;
    }
    showLogin();
  }

  supabase.auth.onAuthStateChange((event, sessionUpdate) => {
    if (sessionUpdate && event === 'SIGNED_IN'
      && (hasExplicitAuth() || inviteFlow)) {
      window.setTimeout(() => {
        if (inviteFlow) showPasswordSetup();
        else showInventory(sessionUpdate.user.id);
      }, 0);
    } else if (event === 'SIGNED_OUT' && !sessionLocked) {
      showLogin();
    }
  });
}

async function authenticate(form, button, message, pendingMessage) {
  if (!navigator.onLine) {
    showMessage(message, 'Connexion impossible hors-ligne. Reconnectez-vous avec vos identifiants une fois la connexion Internet rétablie.', true);
    if (offlineResumeButton) offlineResumeButton.hidden = true;
    return;
  }
  button.disabled = true;
  showMessage(message, pendingMessage);
  const formData = new FormData(form);
  const selectedCompany = sessionLocked
    ? (lockedCompany || companyKey)
    : String(formData.get('company'));
  const password = String(formData.get('password'));
  const payload = sessionLocked
    ? {
        first_name: lockedFirstName || '',
        last_name: lockedLastName || '',
        company: selectedCompany,
        sous_compagnie: organisationKey === 'bs-team' ? localStorage.getItem('bs_sous_compagnie') || '' : '',
        password
      }
    : { full_name: String(formData.get('full_name')).trim(), company: selectedCompany, password };
  const { data, error } = await supabase.functions.invoke('login-by-name', {
    body: payload
  });
  button.disabled = false;
  if (error || !data?.session) {
    if (isOfflineNetworkError(error)) {
      showMessage(message, 'Connexion au serveur impossible. Réessayez avec vos identifiants dès que la connexion Internet est rétablie.', true);
      if (offlineResumeButton) offlineResumeButton.hidden = true;
      return;
    }
    if (showPasswordResetButton) showPasswordResetButton.hidden = false;
    if (sessionLocked && showRenewalPasswordResetButton) showRenewalPasswordResetButton.hidden = false;
    showMessage(message, data?.error || await loginFunctionErrorMessage(error), true);
    return;
  }

  if (showPasswordResetButton) showPasswordResetButton.hidden = true;
  if (showRenewalPasswordResetButton) showRenewalPasswordResetButton.hidden = true;
  if (!sessionLocked) companyKey = selectedCompany;
  if (organisationKey === 'bs-group') localStorage.removeItem('bs_sous_compagnie');
  sessionStorage.setItem('bs_auth_return_url', authReturnKey());
  sessionStorage.setItem('bs_authenticated', '1');
  const { error: sessionError } = await supabase.auth.setSession(data.session);
  if (sessionError) {
    sessionStorage.removeItem('bs_authenticated');
    showMessage(message, friendlyError(sessionError), true);
    return;
  }
  form.reset();
}

function showPasswordSetup() {
  loginPanel.hidden = true;
  passwordResetPanel.hidden = true;
  passwordSetupPanel.hidden = false;
  inventoryPanel.hidden = true;
}

async function showInventory(userId) {
  if (sessionLocked && userId !== lockedUserId) {
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
    const message = 'Pour reprendre, reconnectez-vous avec le compte qui a ouvert cette session.';
    showMessage(sessionRenewalMessage, signOutError ? `${message} ${friendlyError(signOutError)}` : message, true);
    return;
  }

  let { data, error } = await withSessionRetry(() => supabase
    .from('profiles')
    .select('company, sous_compagnie_id, role, first_name, last_name')
    .eq('user_id', userId)
    .maybeSingle());
  if (error && isOfflineNetworkError(error)) {
    const cached = readOfflineCache(OFFLINE_PROFILE_STORAGE_KEY);
    if (cached && cached.userId === userId) {
      data = {
        company: cached.company,
        sous_compagnie_id: cached.sous_compagnie_id || null,
        role: cached.role,
        first_name: cached.first_name,
        last_name: cached.last_name
      };
      error = null;
    } else {
      const message = 'Hors-ligne : aucune session locale enregistrée sur cet appareil. Connectez-vous avec une connexion Internet pour initialiser le mode hors-ligne.';
      if (sessionLocked) showMessage(sessionRenewalMessage, message, true);
      else showMessage(loginMessage, message, true);
      return;
    }
  }
  if (error || !data) {
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
    const message = error ? friendlyError(error) : 'Aucun rôle n’est attribué à ce compte.';
    const detail = signOutError ? `${message} ${friendlyError(signOutError)}` : message;
    if (sessionLocked) showMessage(sessionRenewalMessage, detail, true);
    else showMessage(loginMessage, detail, true);
    return;
  }

  const workspaceCompanyKey = isAdminRole(data.role)
    ? null
    : (organisationKey === 'bs-team' ? await resolveBsTeamCompanyKey(data) : data.company);
  if (workspaceCompanyKey) {
    const { data: companyState, error: companyError } = await supabase
      .from('companies')
      .select('actif')
      .eq('company_key', workspaceCompanyKey)
      .maybeSingle();
    if (!isOfflineNetworkError(companyError) && (companyError || !companyState || companyState.actif === false)) {
      await supabase.auth.signOut({ scope: 'local' });
      sessionStorage.removeItem('bs_authenticated');
      const message = 'Cette entreprise est désactivée. Contactez un administrateur.';
      if (sessionLocked) showMessage(sessionRenewalMessage, message, true);
      else showMessage(loginMessage, message, true);
      return;
    }
  }

  await enterWorkspace(data, userId);
}

async function enterWorkspace(data, userId) {
  activeUserId = userId;
  profile = data;
  writeOfflineCache(OFFLINE_PROFILE_STORAGE_KEY, {
    userId,
    company: data.company,
    sous_compagnie_id: data.sous_compagnie_id || null,
    role: data.role,
    first_name: data.first_name,
    last_name: data.last_name,
    organisationKey
  });
  await loadUserPermissions(userId);
  const urlCompany = requestedCompany && companies[requestedCompany]
    && (organisationKey !== 'bs-team' || String(companies[requestedCompany].compagnieMere) === 'BS TEAM')
    ? requestedCompany
    : null;
  const rememberedCompany = sessionStorage.getItem(`bs_active_company:${organisationKey}`)
    || localStorage.getItem(`bs_company:${organisationKey}`);
  if (!isAdminRole(profile.role)) {
    companyKey = companies[profile.company] ? profile.company : companyKey;
  } else if (organisationKey === 'bs-team') {
    const resolvedCompany = await resolveBsTeamCompanyKey(data);
    companyKey = urlCompany
      || (rememberedCompany && companies[rememberedCompany] ? rememberedCompany : null)
      || resolvedCompany
      || companyKey;
  } else if (urlCompany) {
    companyKey = urlCompany;
  } else if (rememberedCompany && companies[rememberedCompany]) {
    companyKey = rememberedCompany;
  }
  if (companyKey && !companies[companyKey]) {
    await hydrateCompanies([companyKey]);
    if (!companies[companyKey]) {
      companies[companyKey] = {
        name: companyKey,
        invoiceDescription: '',
        pharma: false
      };
      populateCompanySelect(companySelect, { selected: companyKey, filter: companyDirectoryFilter });
    }
  }
  if (organisationKey === 'bs-team' && !companies[companyKey]) {
    companyKey = Object.entries(companies)
      .find(([, value]) => String(value.compagnieMere) === 'BS TEAM')?.[0]
      || companyKey;
  }
  companySelect.value = companyKey;
  if (!companySelect.value && companySelect.options.length) companyKey = companySelect.value;
  syncCompanyDisplay();
  if (openMessagingButton) openMessagingButton.hidden = false;
  const requestedConversation = searchParams.get('conversation') || sessionStorage.getItem('bs_pending_conversation') || '';
  if (requestedConversation) sessionStorage.removeItem('bs_pending_conversation');
  const requestedCall = searchParams.get('call') || sessionStorage.getItem('bs_pending_call') || '';
  const requestedCallAction = searchParams.get('call_action') || sessionStorage.getItem('bs_pending_call_action') || '';
  if (requestedCall) sessionStorage.removeItem('bs_pending_call');
  if (requestedCallAction) sessionStorage.removeItem('bs_pending_call_action');
  const messagingDisplayName = [data?.first_name, data?.last_name].filter(Boolean).join(' ').trim();
  messaging?.start(companyKey, company?.name, userId, messagingDisplayName, {
    initialConversationId: requestedConversation || null,
    initialCallId: requestedCall || null,
    initialCallAction: requestedCallAction || '',
    autoOpen: Boolean(requestedConversation && !requestedCall)
  });
  loginPanel.hidden = true;
  passwordResetPanel.hidden = true;
  passwordSetupPanel.hidden = true;
  inventoryPanel.hidden = false;
  companySwitcher.hidden = !can('switch_company') || (organisationKey === 'bs-team' && !isAdminRole(profile?.role));
  inviteUserPanel.hidden = !can('manage_users');
  productForm.hidden = !can('edit_stock');
  openStockEntryButton.hidden = !can('edit_stock');
  openUserAdminButton.hidden = !can('manage_users') && !can('manage_companies');
  openFinanceButton.hidden = !can('manage_finance');
  openTrashButton.hidden = !can('manage_trash');
  openInvoiceManagementButton.hidden = !can('manage_invoices');
  openCreditSalesButton.hidden = !canViewCreditSales();
  openExpensesButton.hidden = !canViewExpenses();
  expenseForm.hidden = !canCreateExpense();
  openRestockButton.hidden = !can('restock');
  if (!sessionLocked) {
    inventoryList.hidden = false;
    inventoryTrash.hidden = true;
  }
  salesPanel.hidden = !can('view_sales');
  saleForm.hidden = !can('create_sale');
  const fullName = [profile.first_name, profile.last_name]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');
  let displayName = fullName;
  if (!displayName && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    displayName = String(sessionData?.session?.user?.email || '').split('@')[0] || '';
  }
  const roleLabel = roleLabels[normalizeRole(profile.role)] || '';
  document.querySelector('#user-role').textContent = [displayName, roleLabel].filter(Boolean).join(' · ');
  updateInstallButtons();
  if (isInstallAdmin() && readInstallUnlock() && readInstallChoice()) {
    window.setTimeout(() => {
      if (isInstallAdmin() && readInstallUnlock() && readInstallChoice() && !installDeferredPrompt) {
        showMessage(installStatus, 'Chrome ne propose pas l’installation : utilisez le menu du navigateur > Installer l’application.', true);
      }
    }, 1500);
  }
  showMessage(loginMessage, '');
  if (sessionLocked) {
    sessionLocked = false;
    lockedUserId = undefined;
    lockedFirstName = undefined;
  lockedLastName = undefined;
    lockedCompany = undefined;
    sessionLockDialog.close();
    showMessage(sessionRenewalMessage, '');
  }
  resetIdleTimer();
  updatePendingSalesBanner();
  if (navigator.onLine) {
    void syncPendingSales();
    void syncPendingCreditPayments();
    void syncCreditSalesFromServer();
  }
  await Promise.all([loadProducts(), loadSales()]);
  const activeDialogId = sessionStorage.getItem(`bs_active_dialog:${organisationKey}:${companyKey}`);
  const activeDialog = activeDialogId ? document.getElementById(activeDialogId) : null;
  if (activeDialog && activeDialog !== stockEstimateDialog && workspaceDialogs.includes(activeDialog) && !activeDialog.open
    && hasExplicitAuth()) {
    try { activeDialog.showModal(); } catch {}
  }
}

function showLogin() {
  if (redirectingAfterLogout) return;
  lockInstall();
  if (organisationKey === 'bs-team') {
    const pendingConversation = searchParams.get('conversation');
    if (pendingConversation) sessionStorage.setItem('bs_pending_conversation', pendingConversation);
    const pendingCall = searchParams.get('call');
    if (pendingCall) sessionStorage.setItem('bs_pending_call', pendingCall);
    const pendingCallAction = searchParams.get('call_action');
    if (pendingCallAction) sessionStorage.setItem('bs_pending_call_action', pendingCallAction);
    window.location.replace('bs-team-login.html?org=bs-team');
    return;
  }
  window.clearTimeout(idleTimeoutId);
  idleTimeoutId = undefined;
  sessionLocked = false;
  sessionStorage.removeItem('bs_authenticated');
  sessionStorage.removeItem('bs_auth_return_url');
  activeUserId = undefined;
  lockedUserId = undefined;
  lockedFirstName = undefined;
  lockedLastName = undefined;
  lockedCompany = undefined;
  lastActivityAt = 0;
  if (sessionLockDialog.open) sessionLockDialog.close();
  closeWorkspaceDialogs();
  cancelEdit();
  profile = undefined;
  userPermissions = new Map();
  companySwitcher.hidden = true;
  if (openMessagingButton) openMessagingButton.hidden = true;
  messaging?.destroy();
  openTrashButton.hidden = true;
  openFinanceButton.hidden = true;
  openInvoiceManagementButton.hidden = true;
  openCreditSalesButton.hidden = true;
  openRestockButton.hidden = true;
  inventoryList.hidden = false;
  inventoryTrash.hidden = true;
  inviteUserPanel.hidden = true;
  salesPanel.hidden = true;
  passwordResetPanel.hidden = true;
  passwordSetupPanel.hidden = true;
  inviteUserForm.reset();
  managedUsers = [];
  selectedManagedUser = undefined;
  managedUsersRows.replaceChildren();
  managedUsersListPanel.hidden = true;
  userEditPanel.hidden = true;
  userPasswordPanel.hidden = true;
  inviteUserForm.hidden = true;
  managedUsersSearch.value = '';
  showMessage(managedUsersMessage, '');
  showMessage(inviteMessage, '');
  showMessage(saleMessage, '');
  clearSaleCart();
  resetSaleForm();
  clearPendingSaleStockIntake();
  inventoryPanel.hidden = true;
  loginPanel.hidden = false;
  loginForm.reset();
  if (offlineResumeButton) offlineResumeButton.hidden = true;
  products = [];
  stockRows.replaceChildren();
  trashRows.replaceChildren();
  trashEmptyState.hidden = true;
  stockAlertList.replaceChildren();
  stockAlertExpiryList.replaceChildren();
  stockAlerts.hidden = true;
  salesZonesList.replaceChildren();
  saleZonePreview.replaceChildren();
  saleZonePreview.hidden = true;
  salesZonesList.append(saleZonePreview);
  setWorkspaceMenuOpen(false);
  invoiceManagementRows.replaceChildren();
  currentInvoices = [];
  showMessage(inventoryMessage, '');
  showMessage(trashMessage, '');
  showMessage(invoiceManagementMessage, '');
}

async function refreshManagedUsers() {
  const session = await getValidSession();
  if (!session) {
    await logoutToOrganisationLogin();
    return;
  }
  if (!can('manage_users')) {
    showMessage(managedUsersMessage, 'Réservé à l’administrateur.', true);
    return;
  }
  showMessage(managedUsersMessage, 'Chargement des utilisateurs…');
  const { data, error } = await supabase.functions.invoke('manage-users', {
    body: { action: 'list' }
  });
  if (error || data?.error || !Array.isArray(data?.users)) {
    const message = await manageUsersErrorMessage(data, error);
    if (isSessionInvalidMessage(message) || error?.context?.status === 401) {
      await logoutToOrganisationLogin();
      return;
    }
    showMessage(managedUsersMessage, message, true);
    return;
  }
  managedUsers = data.users;
  managedUsersListPanel.hidden = false;
  showMessage(managedUsersMessage, `${managedUsers.length} utilisateur(s) chargé(s).`);
  renderManagedUsers();
}

function renderManagedUsers() {
  const search = managedUsersSearch.value.trim().toLocaleLowerCase('fr');
  const filteredUsers = managedUsers.filter((user) =>
    `${user.first_name} ${user.last_name} ${user.email}`.toLocaleLowerCase('fr').includes(search)
  ).sort((a, b) => {
    const last = (a.last_name || '').localeCompare(b.last_name || '', 'fr');
    if (last !== 0) return last;
    return (a.first_name || '').localeCompare(b.first_name || '', 'fr');
  });
  managedUsersRows.replaceChildren();
  managedUsersEmpty.hidden = filteredUsers.length > 0;

  for (const user of filteredUsers) {
    const row = document.createElement('tr');
    const nameCell = document.createElement('td');
    const name = document.createElement('span');
    name.className = 'managed-user-name';
    name.textContent = `${user.first_name} ${user.last_name}`.trim() || 'Nom non renseigné';
    const email = document.createElement('span');
    email.className = 'managed-user-email';
    email.textContent = user.email;
    nameCell.append(name, email);
    row.append(nameCell);
    addCell(row, isAdminRole(user.role) ? 'Tous les emplacements' : companies[user.company]?.name || 'Non défini');
    addCell(row, roleLabels[normalizeRole(user.role)] || user.role);
    const statusCell = document.createElement('td');
    const status = document.createElement('span');
    status.className = `managed-user-status${user.active ? '' : ' is-inactive'}`;
    status.textContent = user.active ? 'Actif' : 'Désactivé';
    statusCell.append(status);
    row.append(statusCell);

    const actionsCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'managed-user-actions';
    actions.append(
      createManagedUserButton('Modifier', 'edit', user.id),
      createManagedUserButton(user.active ? 'Désactiver' : 'Réactiver', 'status', user.id),
      createManagedUserButton('Mot de passe', 'reset', user.id)
    );
    actionsCell.append(actions);
    row.append(actionsCell);
    managedUsersRows.append(row);
  }
}

function createManagedUserButton(label, action, userId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.userAction = action;
  button.dataset.userId = userId;
  button.textContent = label;
  return button;
}

function syncManagedUserLocationField() {
  const isAdmin = editUserRole.value === 'admin';
  editUserCompany.disabled = isAdmin;
  editUserCompany.required = !isAdmin;
}

function syncPasswordResetMethod() {
  const method = userPasswordForm.querySelector('[name="reset_method"]:checked')?.value;
  const direct = method === 'direct';
  directPasswordFields.hidden = !direct;
  managedNewPassword.disabled = !direct;
  managedConfirmPassword.disabled = !direct;
  managedNewPassword.required = direct;
  managedConfirmPassword.required = direct;
  userPasswordSubmitButton.hidden = !direct;
  userPasswordEmailButton.hidden = direct;
}

function returnToManagedUserList() {
  selectedManagedUser = undefined;
  userEditForm.reset();
  userPasswordForm.reset();
  setPermissionValues(userEditForm, {}, 'viewer');
  syncManagedUserLocationField();
  syncPasswordResetMethod();
  userEditPanel.hidden = true;
  userPasswordPanel.hidden = true;
  managedUsersListPanel.hidden = false;
  inviteUserForm.hidden = true;
  showMessage(userPasswordMessage, '');
}

for (const eventName of ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart']) {
  window.addEventListener(eventName, handleUserActivity, { passive: true });
}
window.addEventListener('focus', handleUserActivity);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') handleUserActivity();
});

function handleUserActivity() {
  if (!profile || sessionLocked) return;
  const now = Date.now();
  if (now - lastActivityAt >= idleTimeoutMs) {
    void lockSession();
    return;
  }

  lastActivityAt = now;
  if (now - lastIdleTimerResetAt >= 1000) resetIdleTimer();
}

function resetIdleTimer() {
  if (!profile || sessionLocked) return;
  lastActivityAt = Date.now();
  lastIdleTimerResetAt = lastActivityAt;
  window.clearTimeout(idleTimeoutId);
  idleTimeoutId = window.setTimeout(checkIdleTimeout, idleTimeoutMs);
}

function checkIdleTimeout() {
  const remaining = idleTimeoutMs - (Date.now() - lastActivityAt);
  if (remaining > 0) {
    idleTimeoutId = window.setTimeout(checkIdleTimeout, remaining);
    return;
  }
  void lockSession();
}

async function lockSession() {
  if (!profile || sessionLocked) return;
  sessionLocked = true;
  lockedUserId = activeUserId;
  lockedFirstName = profile.first_name || '';
  lockedLastName = profile.last_name || '';
  lockedCompany = companyKey;
  window.clearTimeout(idleTimeoutId);
  idleTimeoutId = undefined;
  sessionRenewalForm.reset();
  renewalFullNameInput.value = `${lockedFirstName} ${lockedLastName}`.trim();
  renewalPasswordInput.type = 'password';
  toggleRenewalPasswordVisibilityButton.setAttribute('aria-label', 'Afficher le mot de passe');
  toggleRenewalPasswordVisibilityButton.setAttribute('aria-pressed', 'false');
  showRenewalPasswordResetButton.hidden = true;
  showMessage(sessionRenewalMessage, '');
  if (!sessionLockDialog.open) sessionLockDialog.showModal();
  renewalPasswordInput.focus();

  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) {
    showMessage(sessionRenewalMessage, `La session est verrouillée à l’écran, mais sa fermeture a échoué : ${friendlyError(error)}`, true);
  }
}

function closeWorkspaceDialogs() {
  for (const dialog of workspaceDialogs) {
    if (dialog.open) dialog.close();
  }
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(`bs_active_dialog:${organisationKey}:`)) sessionStorage.removeItem(key);
  }
}

function syncCompanyDisplay() {
  if (profile && !isAdminRole(profile.role) && companies[profile.company]) {
    companyKey = profile.company;
  }
  if (!companies[companyKey]) {
    const fallback = organisationKey === 'bs-team'
      ? Object.entries(companies).find(([key, value]) => key !== 'team' && String(value.compagnieMere) === 'BS TEAM' && value.actif !== false)?.[0]
      : Object.keys(companies).find((key) => key !== 'team' && companies[key]?.actif !== false) || 'print';
    if (fallback) companyKey = fallback;
  }
  company = companies[companyKey] || Object.values(companies).find((value) => value?.actif !== false) || companies.print;
  companyKey = companies[companyKey] ? companyKey : Object.keys(companies).find((key) => companies[key] === company) || 'print';
  sessionStorage.setItem(`bs_active_company:${organisationKey}`, companyKey);
  localStorage.setItem(`bs_company:${organisationKey}`, companyKey);
  try {
    const wasExplicitAuth = hasExplicitAuth();
    const url = new URL(window.location.href);
    url.searchParams.set('org', organisationKey);
    url.searchParams.set('company', companyKey);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    if (wasExplicitAuth) sessionStorage.setItem('bs_auth_return_url', authReturnKey());
  } catch {}
  document.querySelector('#inventory-company').textContent = company.name;
  document.querySelector('#batch-field').hidden = !company.pharma;
  document.querySelector('#expiry-field').hidden = !company.pharma;
  document.querySelector('#expiry-alert-field').hidden = !company.pharma;
  if (companySelect.value !== companyKey) companySelect.value = companyKey;
  applyCompanyLogo(company);
}

const LOGO_POSITIONS = new Set(['center', 'full', 'right', 'left']);

function parseStoredLogo(raw) {
  if (raw && typeof raw === 'object' && typeof raw.src === 'string') {
    const src = raw.src.trim();
    if (src.startsWith('data:image/')) {
      return { src, position: LOGO_POSITIONS.has(raw.position) ? raw.position : 'full' };
    }
    return { src: '', position: 'full' };
  }
  if (typeof raw !== 'string') return { src: '', position: 'full' };
  const value = raw.trim();
  if (!value) return { src: '', position: 'full' };
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed.src === 'string' && parsed.src.startsWith('data:image/')) {
      return { src: parsed.src, position: LOGO_POSITIONS.has(parsed.position) ? parsed.position : 'full' };
    }
  } catch {}
  if (value.startsWith('data:image/')) return { src: value, position: 'full' };
  return { src: '', position: 'full' };
}

function companyLogoFor(record) {
  const parsed = parseStoredLogo(record?.logo);
  if (parsed.src) return parsed.src;
  const raw = typeof record?.logo === 'string' ? record.logo.trim() : '';
  return (raw && !raw.startsWith('{') ? raw : '')
    || (organisationKey === 'bs-team' ? './BS%20TEAM.png' : './logo%20bs%20group%20asbl.png');
}

function applyCompanyLogo(record) {
  const logoUrl = companyLogoFor(record);
  const alt = record?.name || (organisationKey === 'bs-team' ? 'BS TEAM' : 'BS GROUP');
  const targetHeaderLogo = headerLogo || document.querySelector('#app-header-logo');
  const targetSidebarLogo = sidebarLogo || document.querySelector('.workspace-sidebar-logo');
  if (targetHeaderLogo) {
    targetHeaderLogo.src = logoUrl;
    targetHeaderLogo.alt = alt;
  }
  if (targetSidebarLogo) {
    targetSidebarLogo.src = logoUrl;
    targetSidebarLogo.alt = alt;
  }
}

function companyKeyFromName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'entreprise';
}

function can(permission) {
  if (!profile) return false;
  if (isAdminRole(profile.role)) return true;
  if (userPermissions.has(permission)) return userPermissions.get(permission) === true;
  return Boolean(defaultRolePermissions[profile.role]?.has(permission));
}

function canViewCreditSales() {
  return can('credit_sales') || normalizeRole(profile?.role) === 'viewer';
}

function canViewExpenses() {
  if (!profile) return false;
  if (isAdminRole(profile.role)) return true;
  return userPermissions.get('view_expenses') === true || userPermissions.get('create_expense') === true;
}

function canCreateExpense() {
  if (!profile) return false;
  if (isAdminRole(profile.role)) return true;
  return userPermissions.get('create_expense') === true;
}

function canManageFinanceOrAdmin() {
  if (!profile) return false;
  if (isAdminRole(profile.role)) return true;
  return userPermissions.get('manage_finance') === true;
}

async function loadCompanyExpenses() {
  if (sessionExpiredHandled || !supabase || !companyKey) return;
  const range = expensePeriodRange();
  if (!range) {
    showMessage(expensesListMessage, 'Choisissez des dates valides et vérifiez que la date de début ne dépasse pas la date de fin.', true);
    return;
  }
  expensesListMessage.textContent = 'Chargement des dépenses…';
  expensesRows.replaceChildren();

  const { data, error } = await withSessionRetry(() => supabase
    .from('expenses')
    .select('*')
    .eq('company', companyKey)
    .gte('expense_date', range.start)
    .lte('expense_date', range.end)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false }));

  if (error) {
    if (!isAuthError(error)) expensesListMessage.textContent = `Erreur de chargement des dépenses : ${error.message}`;
    return;
  }

  expensesListMessage.textContent = '';
  if (!data || data.length === 0) {
    expensesRows.innerHTML = '<p class="empty-state">Aucune dépense enregistrée pour cette entreprise.</p>';
    return;
  }

  const canDelete = canManageFinanceOrAdmin();
  const frag = document.createDocumentFragment();

  for (const item of data) {
    const row = document.createElement('div');
    row.className = 'expense-row';
    row.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--white); border: 1px solid var(--line); border-radius: 4px;';
    
    const info = document.createElement('div');
    const dateFormatted = item.expense_date || '';
    const motif = item.motif || '';
    const amount = Number(item.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 });
    const currency = item.currency || 'USD';
    const author = item.created_by_name ? ` (par ${escapeHtml(item.created_by_name)})` : '';

    info.innerHTML = `<strong>${dateFormatted}</strong> — ${escapeHtml(motif)} : <strong>${amount} ${currency}</strong><span style="font-size: 0.8rem; color: var(--muted);">${author}</span>`;
    row.append(info);

    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; gap: 8px; align-items: center;';

    const printBtn = document.createElement('button');
    printBtn.className = 'quiet-button';
    printBtn.type = 'button';
    printBtn.textContent = 'Imprimer';
    printBtn.addEventListener('click', () => printExpenseReceipt(item));
    actions.append(printBtn);

    if (canDelete) {
      const delBtn = document.createElement('button');
      delBtn.className = 'quiet-button';
      delBtn.textContent = 'Supprimer';
      delBtn.style.color = '#a63e2a';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Supprimer la dépense "${motif}" (${amount} ${currency}) ?`)) return;
        expensesListMessage.textContent = 'Suppression en cours…';
        const { error: delError } = await withSessionRetry(() => supabase
          .from('expenses')
          .delete()
          .eq('id', item.id));

        if (delError) {
          if (!isAuthError(delError)) expensesListMessage.textContent = `Erreur lors de la suppression : ${delError.message}`;
          return;
        }
        expensesListMessage.textContent = 'Dépense supprimée avec succès.';
        await loadCompanyExpenses();
      });
      actions.append(delBtn);
    }

    row.append(actions);
    frag.append(row);
  }
  expensesRows.append(frag);
}

function cacheCompanyRecords(records) {
  const reserved = new Set(['print', 'cafe', 'pharma', 'tech', 'team']);
  for (const record of records || []) {
    const key = String(record.company_key || companyKeyFromName(record.nom));
    if (!key || reserved.has(key)) continue;
    companies[key] = {
      name: String(record.nom || key),
      invoiceDescription: String(record.invoice_description || ''),
      pharma: Boolean(record.pharma),
      compagnieMere: String(record.compagnie_mere || 'BS GROUP'),
      sousCompagnieId: record.sous_compagnie_id || null,
      actif: record.actif !== false,
      logo: String(record.sous_compagnies?.logo || ''),
      visiblePubliquement: Boolean(record.sous_compagnies?.visible_publiquement)
    };
  }
}

async function hydrateCompanies(keys) {
  if (!supabase) return;
  const reserved = new Set(['print', 'cafe', 'pharma', 'tech', 'team']);
  const unique = [...new Set((keys || []).filter(Boolean))].filter((key) => !reserved.has(key));
  if (!unique.length) return;
  const { data } = await supabase.from('companies').select(COMPANY_COLUMNS).in('company_key', unique);
  cacheCompanyRecords(data);
}

function companySelectAllows(key, value, options) {
  if (key === 'team') return false;
  if (value.actif === false && key !== options.selected) return false;
  if (organisationKey === 'bs-group' && String(value.compagnieMere || 'BS GROUP') === 'BS TEAM') return false;
  if (organisationKey === 'bs-team' && String(value.compagnieMere || '') !== 'BS TEAM') return false;
  if (typeof options.filter === 'function') return options.filter(key, value);
  return true;
}

function companyDirectoryFilter(key, value) {
  return organisationKey !== 'bs-group' || String(value.compagnieMere || 'BS GROUP') !== 'BS TEAM';
}

function populateCompanySelect(select, options = {}) {
  if (!select) return;
  const selected = options.selected ?? select.value;
  const sortRecords = (records) => records.sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr'));
  const records = sortRecords(Object.entries(companies)
    .filter(([key, value]) => companySelectAllows(key, value, { ...options, selected })));
  if (selected && companies[selected]
      && !records.some(([key]) => key === selected)
      && companySelectAllows(selected, companies[selected], { ...options, selected })) {
    records.push([selected, companies[selected]]);
    sortRecords(records);
  }
  select.replaceChildren();
  if (options.blankLabel) {
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = options.blankLabel;
    select.append(blank);
  }
  const hasSelected = records.some(([key]) => key === selected);
  for (const [key, value] of records) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = value.name;
    select.append(option);
  }
  if (hasSelected) select.value = selected;
  else if (options.blankLabel) select.value = '';
  else if (records.length) select.value = records[0][0];
}



function applyCompanyRecords(records) {
  cacheCompanyRecords(records);
  const preferredCompany = requestedCompany && companies[requestedCompany]
    ? requestedCompany
    : profile ? companyKey : (storedCompany && companies[storedCompany] ? storedCompany : null);
  if (preferredCompany && companies[preferredCompany] && (isAdminRole(profile?.role) || !profile)) companyKey = preferredCompany;
  const loginOptions = {
    blankLabel: 'Sélectionnez l’emplacement',
    selected: ''
  };
  populateCompanySelect(loginCompanySelect, loginOptions);
  const companyFilter = companyDirectoryFilter;
  const switcherOptions = { selected: companyKey, filter: companyFilter };
  populateCompanySelect(companySelect, switcherOptions);
  const inviteSelect = document.querySelector('#invite-company');
  const inviteOptions = { blankLabel: 'SÃ©lectionnez l’emplacement', selected: '', filter: companyFilter };
  populateCompanySelect(inviteSelect, inviteOptions);
  const editOptions = { blankLabel: 'SÃ©lectionnez l’emplacement', selected: '', filter: companyFilter };
  populateCompanySelect(editUserCompany, editOptions);
  if (companies[companyKey]) syncCompanyDisplay();
}

async function loadCompanyDirectory(force = false) {
  if (!supabase || (!force && companyDirectoryLoaded)) return;
  let query = supabase
    .from('companies')
    .select(COMPANY_COLUMNS)
    .eq('actif', true)
    .order('nom')
    .limit(COMPANY_DIRECTORY_LIMIT);
  if (organisationKey !== 'all') query = query.eq('compagnie_mere', organisationName);
  const { data, error } = await query;
  if (error || !data) {
    const cached = readOfflineCache(OFFLINE_COMPANIES_STORAGE_KEY, []);
    const records = Array.isArray(cached) ? cached : [];
    if (records.length) {
      companyDirectoryLoaded = true;
      applyCompanyRecords(records);
    }
    return;
  }
  writeOfflineCache(OFFLINE_COMPANIES_STORAGE_KEY, data);
  if (navigator.onLine) await hydrateCompanies([requestedCompany, activeCompanyKey, storedCompany, companyKey]);
  companyDirectoryLoaded = true;
  applyCompanyRecords(data);
}

async function loadUserPermissions(userId) {
  userPermissions = new Map();
  if (!supabase || !userId) return;
  const { data, error } = await withSessionRetry(() => supabase
    .from('user_permissions')
    .select('permission_key, allowed')
    .eq('user_id', userId));
  if (isAuthError(error)) return;
  let rows = data;
  if (error || !rows) {
    const cached = readOfflineCache(`${OFFLINE_PERMISSIONS_STORAGE_KEY}:${userId}`, []);
    rows = Array.isArray(cached) ? cached : [];
  } else {
    writeOfflineCache(`${OFFLINE_PERMISSIONS_STORAGE_KEY}:${userId}`, rows);
  }
  for (const row of rows || []) {
    if (permissionKeys.includes(row.permission_key)) userPermissions.set(row.permission_key, Boolean(row.allowed));
  }
}

function readPermissionValues(form) {
  const values = {};
  for (const key of permissionKeys) {
    const input = form?.querySelector(`[name="permission_${key}"]`);
    if (input) values[key] = Boolean(input.checked);
  }
  return values;
}

function setPermissionValues(form, values = {}, role = '') {
  for (const key of permissionKeys) {
    const input = form?.querySelector(`[name="permission_${key}"]`);
    if (!input) continue;
    input.checked = Object.prototype.hasOwnProperty.call(values, key)
      ? Boolean(values[key])
      : Boolean(defaultRolePermissions[role]?.has(key));
  }
}

function populatePermissionOptions() {
  for (const form of [inviteUserForm, userEditForm, companyInviteForm]) {
    const container = form?.querySelector('.permission-options');
    if (!container) continue;
    container.replaceChildren();
    const legend = document.createElement('legend');
    legend.textContent = 'Accès aux fonctions';
    container.append(legend);
    for (const key of permissionKeys) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = `permission_${key}`;
      label.append(input, document.createTextNode(` ${permissionLabels[key]}`));
      container.append(label);
    }
  }
  setPermissionValues(inviteUserForm, {}, 'manager');
  setPermissionValues(userEditForm, {}, 'viewer');
  setPermissionValues(companyInviteForm, {}, 'manager');
}

async function loadProducts() {
  if (!supabase || !(await getValidSession())) return false;
  const requestId = ++productsLoadRequestId;
  stockAlerts.hidden = true;
  stockAlertList.replaceChildren();
  stockAlertExpiryList.replaceChildren();
  showMessage(inventoryMessage, 'Chargement du stock…');
  let query = supabase
    .from('inventory')
    .select('id, company, name, sku, quantity, unit, unit_price, price_currency, threshold, batch, expiry, expiry_alert_months, sous_compagnie_id')
    .is('deleted_at', null)
    .order('name');
  query = await applyCompanyScope(query, companyKey);
  const { data, error } = await query;
  if (error) {
    if (isAuthError(error)) {
      showExpiredSessionLogin();
      return false;
    }
    if (isOfflineNetworkError(error)) {
      const cached = readOfflineCache(`${OFFLINE_PRODUCTS_STORAGE_KEY}:${offlineScope()}`);
      if (cached && Array.isArray(cached.items) && (!cached.company || cached.company === companyKey) && requestId === productsLoadRequestId) {
        products = cached.items.filter((item) => !item.company || item.company === companyKey);
        showMessage(inventoryMessage, 'Mode hors-ligne : stock affiché depuis le cache de cet appareil.');
        syncProductEntryMode();
        populateSaleProducts();
        renderStockAlerts();
        renderProducts();
        return true;
      }
      if (requestId === productsLoadRequestId) {
        showMessage(inventoryMessage, 'Mode hors-ligne : aucun stock enregistré localement pour cet emplacement.', true);
      }
      return false;
    }
    if (requestId === productsLoadRequestId) {
      const migrationRequired = error.message?.includes('expiry_alert_months');
      const message = migrationRequired
        ? `Mise à jour SQL requise. Exécutez supabase/expiry-alerts.sql : ${error.message}`
        : inventoryTrashErrorMessage(error);
      showMessage(inventoryMessage, message, true);
    }
    return false;
  }
  if (requestId !== productsLoadRequestId) return false;
  products = data || [];
  writeOfflineCache(`${OFFLINE_PRODUCTS_STORAGE_KEY}:${offlineScope()}`, { company: companyKey, items: products });
  showMessage(inventoryMessage, '');
  syncProductEntryMode();
  populateSaleProducts();
  renderStockAlerts();
  renderProducts();
  return true;
}

async function loadInventoryTrash() {
  trashRows.replaceChildren();
  trashEmptyState.hidden = true;
  showMessage(trashMessage, 'Chargement de la corbeille…');
  const { data, error } = await safeRpc('get_all_trash', { p_company: companyKey });
  if (error) {
    showMessage(trashMessage, salesManagementErrorMessage(error), true);
    return false;
  }

  const items = data || [];
  trashEmptyState.hidden = items.length > 0;
  for (const item of items) {
    const row = document.createElement('tr');
    addCell(row, { stock: 'Stock', sale: 'Vente', invoice: 'Facture' }[item.source] || item.source);
    addCell(row, companies[item.company]?.name || item.company);
    addCell(row, item.title);
    addCell(row, item.reference || '—');
    addCell(row, item.quantity == null ? '—' : `${item.quantity} ${item.unit || ''}`.trim());
    addCell(row, item.reason);
    addCell(row, item.deleted_by_name);
    addCell(row, formatFrenchDate(new Date(item.deleted_at), true));

    const actionCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const restoreButton = createActionButton('Restaurer', 'restore', item.item_id, `Restaurer ${item.title}`);
    restoreButton.dataset.source = item.source;
    restoreButton.dataset.name = item.title;
    actions.append(restoreButton);
    actionCell.append(actions);
    row.append(actionCell);
    trashRows.append(row);
  }
  showMessage(trashMessage, '');
  return true;
}

function financePeriodCalendarDates(financeRange) {
  const startDate = new Date(financeRange.start);
  const endDate = new Date(new Date(financeRange.end).getTime() - 1);
  return { start: toDateInputValue(startDate), end: toDateInputValue(endDate) };
}

function exchangeRateStorageKey() {
  return `bs_usd_to_cdf_rate:${offlineScope()}`;
}

function exchangeRatePendingKey() {
  return `bs_usd_to_cdf_rate_pending:${offlineScope()}`;
}

function cachedExchangeRate() {
  return Number(localStorage.getItem(exchangeRateStorageKey())) || null;
}

function hasPendingExchangeRate() {
  return localStorage.getItem(exchangeRatePendingKey()) === '1';
}

function renderFinancePeriodSummary() {
  const expenseTotals = { USD: 0, CDF: 0 };
  for (const expense of currentFinanceExpenses) {
    const currency = normalizeCurrency(expense.currency);
    if (expenseTotals[currency] !== undefined) expenseTotals[currency] += Number(expense.amount || 0);
  }
  financeExpensesAmounts.textContent = `${formatMoney(expenseTotals.CDF, 'CDF')} / ${formatMoney(expenseTotals.USD, 'USD')}`;
  financeExpensesDetailTotal.textContent = formatCurrencyTotals(
    currentFinanceExpenses,
    (expense) => expense.amount,
    (expense) => expense.currency
  );

  const canEditRate = canManageFinanceOrAdmin();
  financeExchangeRateInput.readOnly = !canEditRate;
  if (document.activeElement !== financeExchangeRateInput) {
    financeExchangeRateInput.value = currentExchangeRate ? String(currentExchangeRate) : '';
  }

  const salesTotals = { CDF: 0, USD: 0 };
  for (const sale of currentFinanceSales) {
    const currency = normalizeCurrency(sale.currency);
    if (salesTotals[currency] !== undefined) salesTotals[currency] += Number(sale.total_amount || 0);
  }
  const salesTotalFormatted = formatCurrencyTotals(
    currentFinanceSales,
    (sale) => sale.total_amount,
    (sale) => sale.currency
  );
  const rate = Number(financeExchangeRateInput.value);
  if (!Number.isFinite(rate) || rate <= 0) {
    financeCashTotal.textContent = salesTotalFormatted;
    financeTotalUsd.textContent = '—';
    financeCashDetail.textContent = 'Saisissez le taux du jour (1 USD = … CDF) pour calculer le total caisse et le montant total en USD.';
    return;
  }

  const expensesInCdf = expenseTotals.CDF + expenseTotals.USD * rate;
  const expensesInUsd = expenseTotals.USD + expenseTotals.CDF / rate;
  const salesInCdf = salesTotals.CDF + salesTotals.USD * rate;
  const salesInUsd = salesTotals.USD + salesTotals.CDF / rate;
  const cashInCdf = salesInCdf - expensesInCdf;
  const cashInUsd = salesInUsd - expensesInUsd;
  financeCashTotal.textContent = formatMoney(cashInCdf, 'CDF');
  financeTotalUsd.textContent = formatMoney(cashInUsd, 'USD');
  const rateLabel = rate.toLocaleString('fr-CD', { maximumFractionDigits: 4 });
  financeCashDetail.textContent = `Ventes ${formatMoney(salesTotals.CDF, 'CDF')} + ${formatMoney(salesTotals.USD, 'USD')} − Dépenses ${formatMoney(expenseTotals.CDF, 'CDF')} + ${formatMoney(expenseTotals.USD, 'USD')} au taux 1 USD = ${rateLabel} CDF (dépenses estimées ${formatMoney(expensesInUsd, 'USD')}).`;
}

async function loadFinancePeriodSummary(financeRange) {
  const requestId = financeLoadRequestId;
  const financeCompany = companyKey;
  currentFinancePeriodDates = financePeriodCalendarDates(financeRange);
  const periodLabel = financeRange.label.replace(/^Ventes/, 'Dépenses');
  financeExpensesLabel.textContent = periodLabel;
  financeExpensesDetailLabel.textContent = periodLabel;
  currentExchangeRate = cachedExchangeRate();
  if (!supabase) {
    renderFinancePeriodSummary();
    return;
  }

  const [expensesResult, rateResult] = await Promise.all([
    withSessionRetry(() => supabase.from('expenses')
      .select('id, company, motif, amount, currency, expense_date, created_by_name')
      .eq('company', financeCompany)
      .gte('expense_date', currentFinancePeriodDates.start)
      .lte('expense_date', currentFinancePeriodDates.end)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })),
    withSessionRetry(() => supabase.from('company_exchange_rates')
      .select('company, usd_to_cdf_rate, updated_at, updated_by_name')
      .eq('company', financeCompany)
      .maybeSingle())
  ]);

  if (requestId !== financeLoadRequestId || financeCompany !== companyKey) return;
  if (expensesResult.error) {
    showMessage(financeExchangeRateMessage, `Erreur de chargement des dépenses : ${expensesResult.error.message}`, true);
  } else {
    currentFinanceExpenses = expensesResult.data || [];
  }
  if (!rateResult.error && Number(rateResult.data?.usd_to_cdf_rate) > 0) {
    const dbRate = Number(rateResult.data.usd_to_cdf_rate);
    if (!cachedExchangeRate()) {
      currentExchangeRate = dbRate;
      localStorage.setItem(exchangeRateStorageKey(), String(currentExchangeRate));
    }
  }
  if (hasPendingExchangeRate() && canManageFinanceOrAdmin()) {
    void persistFinanceExchangeRate(currentExchangeRate || cachedExchangeRate(), true);
  }
  renderFinancePeriodSummary();
}

financeExchangeRateInput.addEventListener('input', () => {
  renderFinancePeriodSummary();
});

async function persistFinanceExchangeRate(rate, silent = false) {
  if (sessionExpiredHandled || !canManageFinanceOrAdmin() || !supabase || !companyKey || financeRateSaveInFlight) return false;
  const rateCompany = isAdminRole(profile.role) ? companyKey : (companies[profile.company] ? profile.company : null);
  if (!rateCompany || !Number.isFinite(rate) || rate <= 0) return false;
  const { data: authData, error: authCheckError } = await supabase.auth.getUser();
  if (isAuthError(authCheckError) || !authData?.user || (activeUserId && authData.user.id !== activeUserId)) {
    localStorage.removeItem(exchangeRatePendingKey());
    showExpiredSessionLogin();
    return false;
  }
  financeRateSaveInFlight = true;
  if (!silent) showMessage(financeExchangeRateMessage, 'Enregistrement du taux…');
  let error = null;
  const updateResult = await withSessionRetry(() => supabase
    .from('company_exchange_rates')
    .update({ usd_to_cdf_rate: rate })
    .eq('company', rateCompany)
    .select('company'));
  error = updateResult.error;
  if (!error && (!updateResult.data || updateResult.data.length === 0)) {
    const insertResult = await withSessionRetry(() => supabase
      .from('company_exchange_rates')
      .insert({ company: rateCompany, usd_to_cdf_rate: rate }));
    error = insertResult.error;
  }
  financeRateSaveInFlight = false;
  if (error) {
    console.error('exchange-rate-save', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      rateCompany,
      activeUserId,
      role: profile?.role,
      profileCompany: profile?.company
    });
    if (isAuthError(error)) {
      localStorage.removeItem(exchangeRatePendingKey());
    } else {
      localStorage.setItem(exchangeRatePendingKey(), '1');
      if (!silent) {
        const reason = isPermissionDenied(error)
          ? "enregistrement serveur refusé (permission « Consulter les finances »/manage_finance ou migration SQL non appliquée)."
          : friendlyError(error);
        showMessage(financeExchangeRateMessage, `Taux gardé sur cet appareil, mais ${reason}`, true);
      }
    }
    return false;
  }
  localStorage.removeItem(exchangeRatePendingKey());
  if (!silent) showMessage(financeExchangeRateMessage, 'Taux du jour enregistré.');
  return true;
}

let financeRateSaveInFlight = false;
financeExchangeRateInput.addEventListener('change', async () => {
  const rate = Number(financeExchangeRateInput.value);
  if (!Number.isFinite(rate) || rate <= 0) {
    if (financeExchangeRateInput.value) {
      showMessage(financeExchangeRateMessage, 'Saisissez un taux supérieur à 0 (1 USD = … CDF).', true);
    }
    return;
  }
  if (currentExchangeRate && Math.abs(rate - currentExchangeRate) < 0.0001 && !hasPendingExchangeRate()) return;
  currentExchangeRate = rate;
  localStorage.setItem(exchangeRateStorageKey(), String(rate));
  localStorage.setItem(exchangeRatePendingKey(), '1');
  renderFinancePeriodSummary();
  await persistFinanceExchangeRate(rate, false);
});

financeExpensesSummaryButton.addEventListener('click', () => {
  financeExpensesDetailRows.replaceChildren();
  financeExpensesDetailLabel.textContent = financeExpensesLabel.textContent;
  if (currentFinanceExpenses.length === 0) {
    financeExpensesDetailRows.innerHTML = '<p class="empty-state">Aucune dépense sur cette période.</p>';
  } else {
    const frag = document.createDocumentFragment();
    for (const expense of currentFinanceExpenses) {
      const row = document.createElement('div');
      row.className = 'expense-row';
      row.style.cssText = 'display: flex; justify-content: space-between; gap: 12px; padding: 10px 14px; background: var(--white); border: 1px solid var(--line); border-radius: 4px;';
      const amount = Number(expense.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2 });
      const currency = normalizeCurrency(expense.currency);
      const info = document.createElement('div');
      info.innerHTML = `<strong>${escapeHtml(expense.expense_date || '')}</strong> — ${escapeHtml(expense.motif || '')} : <strong>${amount} ${escapeHtml(currency)}</strong>`;
      row.append(info);
      frag.append(row);
    }
    financeExpensesDetailRows.append(frag);
  }
  financeExpensesDetailDialog.showModal();
});

async function loadSales() {
  if (!activeSalesRange) return false;
  if (!supabase || !(await getValidSession())) return false;
  const requestId = ++salesLoadRequestId;
  const salesRange = activeSalesRange;
  const salesCompany = companyKey;
  const pageSize = 1000;
  const sales = [];
  showMessage(saleMessage, 'Chargement des ventes�');

  for (let offset = 0; ; offset += pageSize) {
    let salesQuery = supabase
      .from('sales')
      .select('id, company, item_name, quantity, unit_price, total_amount, currency, sold_at, sold_by_name, sale_batch_id, batch_position, sous_compagnie_id')
      .is('voided_at', null)
      .is('invoice_archived_at', null)
      .gte('sold_at', salesRange.start)
      .lt('sold_at', salesRange.end)
      .order('sold_at', { ascending: false })
      .order('sale_batch_id', { ascending: false })
      .order('batch_position', { ascending: true })
      .range(offset, offset + pageSize - 1);
    salesQuery = await applyCompanyScope(salesQuery, salesCompany);
    if (requestId !== salesLoadRequestId) return false;
    const { data, error } = await salesQuery;
    if (requestId !== salesLoadRequestId) return false;
    if (error) {
      if (isAuthError(error)) {
        showExpiredSessionLogin();
        return false;
      }
      if (isOfflineNetworkError(error)) {
        const cached = readOfflineCache(`${OFFLINE_SALES_STORAGE_KEY}:${offlineScope()}`);
        if (cached && Array.isArray(cached.items) && (!cached.company || cached.company === companyKey) && requestId === salesLoadRequestId) {
          const cachedSales = cached.items.filter((row) => (!row.company || row.company === companyKey)
            && (!row.sold_at || (row.sold_at >= salesRange.start && row.sold_at < salesRange.end)));
          renderSales(cachedSales, salesRange);
          showMessage(saleMessage, 'Mode hors-ligne : ventes affichées depuis le cache de cet appareil.');
          return true;
        }
      }
      const schemaColumns = ['sold_by_name', 'sale_batch_id', 'batch_position'];
      const message = schemaColumns.some((column) => error.message?.includes(column))
        ? `Mise à jour SQL requise (supabase/upgrade-companies-sales.sql) : ${error.message}`
        : salesManagementErrorMessage(error);
      showMessage(saleMessage, message, true);
      return false;
    }

    sales.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  writeOfflineCache(`${OFFLINE_SALES_STORAGE_KEY}:${offlineScope()}`, { company: companyKey, items: sales, range: salesRange });
  renderSales(sales, salesRange);
  currentSales = sales;
  migrateCreditZonesToCompany();
  renderCreditZones();
  showMessage(saleMessage, '');
  return true;
}

async function loadInvoiceManagement() {
  const requestId = ++invoicesLoadRequestId;
  currentInvoices = [];
  invoiceManagementRows.replaceChildren();
  invoiceManagementEmptyState.hidden = true;
  showMessage(invoiceManagementMessage, 'Chargement des factures…');
  const { data, error } = await safeRpc('get_invoice_management');
  if (requestId !== invoicesLoadRequestId) return false;
  if (error) {
    showMessage(invoiceManagementMessage, salesManagementErrorMessage(error), true);
    return false;
  }

  currentInvoices = data || [];
  renderInvoiceManagement();
  showMessage(invoiceManagementMessage, '');
  return true;
}

function renderInvoiceManagement() {
  invoiceManagementRows.replaceChildren();
  invoiceManagementEmptyState.hidden = currentInvoices.length > 0;
  renderDashboard();
  for (const invoice of currentInvoices) {
    const row = document.createElement('tr');
    const activeCount = Number(invoice.active_item_count || 0);
    const cancelledCount = Number(invoice.cancelled_item_count || 0);
    addCell(row, invoice.invoice_number || '—');
    addCell(row, companies[invoice.company]?.name || invoice.company);
    addCell(row, formatSaleDateTime(invoice.sold_at));
    addCell(row, invoice.sold_by_name || '—');
    addCell(row, `${activeCount}${cancelledCount ? ` (${cancelledCount} retiré(s))` : ''}`);
    addCell(row, formatMoney(invoice.total_amount, invoice.currency));
    addCell(row, activeCount === 0 ? 'Toutes les lignes retirées' : cancelledCount ? 'Partiellement retirée' : 'Active');

    const actionCell = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    if (activeCount > 0) {
      actions.append(createActionButton(
        'Imprimer',
        'print-invoice',
        invoice.sale_batch_id,
        `Imprimer la facture ${invoice.invoice_number}`
      ));
    }
    if (isAdminRole(profile?.role)) {
      const archiveButton = createActionButton(
        'Retirer',
        'remove-invoice',
        invoice.sale_batch_id,
        `Retirer la facture ${invoice.invoice_number}`
      );
      archiveButton.classList.add('admin-hover-button');
      actions.append(archiveButton);
    }
    actionCell.append(actions);
    row.append(actionCell);
    invoiceManagementRows.append(row);
  }
}

function creditStatusByBatchId() {
  const statuses = new Map();
  for (const zone of creditZones) {
    if (!zone.saleBatchId || !creditZoneMatchesCompany(zone)) continue;
    const remaining = creditZoneRemaining(zone);
    const paid = Number(zone.paid) > 0;
    const rank = remaining <= 0 ? 2 : (paid ? 1 : 0);
    const status = remaining <= 0 ? 'paye' : (paid ? 'partiel' : 'credit');
    const existing = statuses.get(zone.saleBatchId);
    if (!existing || rank >= existing.rank) {
      statuses.set(zone.saleBatchId, { rank, status });
    }
  }
  return statuses;
}

function createCreditStatusBadge(status) {
  const badge = document.createElement('span');
  badge.className = 'credit-zone-status-badge';
  if (status === 'paye' || status === 'payé') {
    badge.classList.add('is-paid');
    badge.textContent = 'Payé';
  } else if (status === 'partiel' || String(status).startsWith('partiellement')) {
    badge.classList.add('is-partial');
    badge.textContent = 'Partiellement payé';
  } else {
    badge.classList.add('is-unpaid');
    badge.textContent = 'Crédit';
  }
  return badge;
}

function renderSales(sales, salesRange) {
  currentSales = sales;
  migrateCreditZonesToCompany();
  salesZonesList.replaceChildren();
  saleZonePreview.replaceChildren();
  saleZonePreview.hidden = true;
  salesEmptyState.hidden = sales.length > 0;
  salesPeriodLabel.textContent = salesRange.label;
  salesPeriodTotal.textContent = formatCurrencyTotals(
    sales,
    (sale) => sale.total_amount,
    (sale) => sale.currency
  );

  const zones = new Map();
  for (const sale of sales) {
    if (!zones.has(sale.sale_batch_id)) zones.set(sale.sale_batch_id, []);
    zones.get(sale.sale_batch_id).push(sale);
  }
  const creditStatuses = creditStatusByBatchId();

  for (const [batchId, zoneSales] of zones) {
    const firstSale = zoneSales[0];
    const zoneEl = document.createElement('article');
    zoneEl.className = 'sale-zone';

    const summary = document.createElement('button');
    summary.type = 'button';
    summary.className = 'sale-zone-summary';
    summary.dataset.action = 'toggle-sale-zone';
    summary.dataset.id = batchId;
    summary.setAttribute('aria-expanded', 'false');
    const summaryText = document.createElement('span');
    summaryText.textContent = `${formatSaleDateTime(firstSale.sold_at)} · Validé par : ${firstSale.sold_by_name || '—'} · Total : ${formatCurrencyTotals(zoneSales, (s) => s.total_amount, (s) => s.currency)}`;
    summary.append(summaryText);
    const creditStatus = creditStatuses.get(batchId)?.status;
    if (creditStatus) summary.append(createCreditStatusBadge(creditStatus));
    zoneEl.append(summary);

    const detail = document.createElement('div');
    detail.className = 'sale-zone-detail';
    detail.hidden = true;

    const detailHeader = document.createElement('div');
    detailHeader.className = 'sale-zone-detail-header';
    const printButton = createActionButton('Imprimer', 'print-invoice', batchId, `Imprimer la zone du ${formatSaleDateTime(firstSale.sold_at)}`);
    detailHeader.append(printButton);
    detail.append(detailHeader);

    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const label of ['Article', 'Quantité', 'Prix unitaire', 'Total', '']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = document.createElement('tbody');
    for (const sale of zoneSales) {
      const row = document.createElement('tr');
      addCell(row, sale.item_name);
      addCell(row, String(sale.quantity));
      addCell(row, formatMoney(sale.unit_price, sale.currency));
      addCell(row, formatMoney(sale.total_amount, sale.currency));
      const actionCell = document.createElement('td');
      if (isAdminRole(profile?.role)) {
        const removeButton = createActionButton('Retirer', 'remove-sale', sale.id, `Retirer ${sale.item_name} de la vente`);
        removeButton.classList.add('admin-hover-button');
        actionCell.append(removeButton);
      }
      row.append(actionCell);
      tbody.append(row);
    }
    table.append(thead, tbody);
    tableScroll.append(table);
    detail.append(tableScroll);
    zoneEl.append(detail);
    salesZonesList.append(zoneEl);
  }
  salesZonesList.append(saleZonePreview);
  renderDashboard();
}

function syncProductEntryMode() {
  const detailInputs = Array.from(productDetailsGrid.querySelectorAll('input'));
  if (editingProductId) {
    productDetailsGrid.hidden = false;
    detailInputs.forEach((input) => { input.disabled = false; });
    productMatchMessage.hidden = true;
    productSubmitButton.disabled = false;
    return;
  }

  const existingProduct = findMatchingProduct();
  productDetailsGrid.hidden = Boolean(existingProduct);
  detailInputs.forEach((input) => { input.disabled = Boolean(existingProduct); });
  if (existingProduct) productCurrencyControl.closePicker();
  productMatchMessage.hidden = !existingProduct;
  productMatchMessage.classList.toggle('is-match', Boolean(existingProduct));
  if (existingProduct) {
    productMatchMessage.textContent = `Article déjà en stock : ${existingProduct.quantity} ${existingProduct.unit}. La quantité entrée sera ajoutée au stock actuel.`;
    productFormTitle.textContent = `Entrée en stock : ${existingProduct.name}`;
  } else {
    productMatchMessage.textContent = '';
    productFormTitle.textContent = 'Entrée en stock';
  }

  const validEntry = productNameInput.value.trim()
    && Number.isInteger(Number(productQuantityInput.value))
    && Number(productQuantityInput.value) > 0;
  const validNewProduct = existingProduct
    || (productForm.elements.unit.value.trim()
      && productForm.elements.unit_price.value.trim() !== ''
      && Number.isFinite(Number(productForm.elements.unit_price.value))
      && Number(productForm.elements.unit_price.value) >= 0
      && Number.isInteger(Number(productForm.elements.threshold.value))
      && Number(productForm.elements.threshold.value) >= 0);
  productSubmitButton.disabled = !validEntry || !validNewProduct;
  productSubmitLabel.textContent = existingProduct
    ? 'Mettre à jour la quantité de l’article'
    : productNameInput.value.trim() ? 'Ajouter l’article en stock' : 'Entrée en stock';
  productSubmitIcon.textContent = existingProduct ? '↗' : '+';
}

function findMatchingProduct() {
  const sku = productSkuInput.value.trim().toLocaleLowerCase('fr');
  const name = productNameInput.value.trim().toLocaleLowerCase('fr');
  if (sku) {
    return products.find((product) => String(product.sku || '').trim().toLocaleLowerCase('fr') === sku);
  }
  if (name) {
    return products.find((product) => String(product.name || '').trim().toLocaleLowerCase('fr') === name);
  }
  return undefined;
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateSalesRange(startValue, endValue) {
  const start = parseDateInput(startValue);
  const lastDay = parseDateInput(endValue);
  if (!start || !lastDay || lastDay < start) return null;
  const end = new Date(lastDay);
  end.setDate(end.getDate() + 1);
  const label = startValue === endValue
    ? `Ventes du ${formatCalendarDate(start)}`
    : `Ventes du ${formatCalendarDate(start)} au ${formatCalendarDate(lastDay)}`;
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    label
  };
}

function parseDateInput(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || ''));
  if (!match) return null;
  const [, dayValue, monthValue, yearValue] = match;
  const year = Number(yearValue);
  const month = Number(monthValue);
  const day = Number(dayValue);
  const date = new Date(year, month - 1, day);
  return toDateInputValue(date) === `${yearValue}-${monthValue}-${dayValue}` ? date : null;
}

function formatFrenchDate(date, includeTime = false) {
  const options = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lubumbashi'
  };
  if (includeTime) Object.assign(options, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = new Intl.DateTimeFormat('fr-CD', options).formatToParts(date);
  const fields = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  const month = `${fields.month[0].toLocaleUpperCase('fr-CD')}${fields.month.slice(1)}`;
  const formattedDate = `${fields.day} ${month} ${fields.year}`;
  return includeTime ? `${formattedDate} à ${fields.hour}:${fields.minute}` : formattedDate;
}

function formatCalendarDate(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${date.getFullYear()}`;
}

function formatDateOnly(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return '—';
  const [, year, month, day] = match;
  return `${day}-${month}-${year}`;
}

function formatSaleDateTime(value) {
  return formatFrenchDate(new Date(value), true);
}

function printDocumentContent(sourceEl) {
  documentPrintArea.replaceChildren(...Array.from(sourceEl.childNodes).map((node) => node.cloneNode(true)));
  document.body.classList.add('printing-document');
  const cleanup = () => {
    document.body.classList.remove('printing-document');
    documentPrintArea.replaceChildren();
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 60000);
}

async function printInvoice(batchId, expectedCompany = null, messageTarget = saleMessage) {
  const { data: sales, error: salesError } = await supabase
    .from('sales')
    .select('id, company, item_name, quantity, unit_price, total_amount, currency, sold_at, sold_by_name, sale_batch_id, batch_position')
    .eq('sale_batch_id', batchId)
    .is('voided_at', null)
    .is('invoice_archived_at', null)
    .order('batch_position', { ascending: true })
    .order('id', { ascending: true });
  if (salesError) {
    showMessage(messageTarget, salesManagementErrorMessage(salesError), true);
    return;
  }
  if (!sales?.length || (expectedCompany && sales.some((sale) => sale.company !== expectedCompany))) {
    showMessage(messageTarget, 'Aucune ligne active trouvée pour cette facture.', true);
    return;
  }

  await hydrateCompanies([sales[0].company]);
  const invoiceCompany = companies[sales[0].company];
  if (!invoiceCompany || sales.some((sale) => sale.company !== sales[0].company)) {
    showMessage(messageTarget, 'Les lignes de cette facture ne correspondent pas à une seule entreprise.', true);
    return;
  }
  const invoiceCurrency = normalizeCurrency(sales[0].currency);
  if (sales.some((sale) => normalizeCurrency(sale.currency) !== invoiceCurrency)) {
    showMessage(messageTarget, 'Les lignes de cette facture utilisent plusieurs devises.', true);
    return;
  }

  showMessage(messageTarget, 'Préparation de la facture…');
  let invoiceNumberResult;
  try {
    invoiceNumberResult = await safeRpc('prepare_invoice_number_for_print', {
      p_sale_batch_id: batchId
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'erreur de connexion';
    showMessage(messageTarget, `Impossible de préparer la facture : ${detail}.`, true);
    return;
  }
  const { data: invoiceNumber, error: invoiceNumberError } = invoiceNumberResult;
  if (invoiceNumberError) {
    const migrationRequired = invoiceNumberError.code === 'PGRST202'
      || invoiceNumberError.message?.includes('prepare_invoice_number_for_print');
    const message = migrationRequired
      ? salesManagementErrorMessage(invoiceNumberError)
      : friendlyError(invoiceNumberError);
    showMessage(messageTarget, message, true);
    return;
  }
  if (typeof invoiceNumber !== 'string' || !invoiceNumber.trim()) {
    showMessage(messageTarget, 'Le numéro de facture n’a pas pu être attribué.', true);
    return;
  }

  const invoice = document.createElement('main');
  invoice.id = 'invoice-print';
  const invoiceHeader = document.createElement('header');
  invoiceHeader.className = 'invoice-header';
  const showLogo = organisationKey !== 'bs-team';
  if (!showLogo) invoiceHeader.classList.add('invoice-header-compact');
  const logo = showLogo ? document.createElement('img') : null;
  if (logo) {
    logo.className = 'invoice-logo';
    logo.alt = invoiceCompany.name;
    logo.src = companyLogoForCompanyKey(sales[0].company);
  }
  const companyDetails = document.createElement('div');
  companyDetails.className = 'invoice-company';
  if (!showLogo) {
    companyDetails.style.borderLeft = 'none';
    companyDetails.style.paddingLeft = '0';
  }
  const companyName = document.createElement('h2');
  companyName.className = 'invoice-company-name';
  companyName.textContent = invoiceCompany.name;
  const descriptionText = String(invoiceCompany.invoiceDescription || '').trim();
  if (descriptionText) {
    const companyDescription = document.createElement('p');
    companyDescription.className = 'invoice-company-description';
    companyDescription.textContent = descriptionText;
    companyDetails.append(companyName, companyDescription);
  } else {
    companyDetails.append(companyName);
  }
  if (logo) invoiceHeader.append(logo, companyDetails);
  else invoiceHeader.append(companyDetails);

  const title = document.createElement('h1');
  title.className = 'invoice-title';
  title.textContent = `FACTURE N° ${invoiceNumber}`;
  invoice.append(invoiceHeader, title);

  const invoiceContent = document.createElement('section');
  invoiceContent.className = 'invoice-content';
  const imagesToDecode = [];
  if (showLogo) {
    const watermark = document.createElement('img');
    watermark.className = 'invoice-watermark';
    watermark.alt = '';
    watermark.setAttribute('aria-hidden', 'true');
    watermark.src = logo.src;
    invoiceContent.append(watermark);
    imagesToDecode.push(logo, watermark);
  }
  const table = document.createElement('table');
  table.className = 'invoice-table';
  const tableHeader = table.createTHead();
  const headerRow = tableHeader.insertRow();
  for (const label of ['N°', 'LIBELLÉS', 'Q.TÉ', `P.U (${invoiceCurrency})`, `P.T (${invoiceCurrency})`]) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    headerRow.append(cell);
  }
  const body = table.createTBody();
  let total = 0;
  const visibleRows = Math.max(sales.length, 3);
  for (let index = 0; index < visibleRows; index += 1) {
    const sale = sales[index];
    const row = body.insertRow();
    row.className = 'invoice-item-row';
    const values = sale
      ? [
        String(index + 1),
        sale.item_name,
        String(sale.quantity),
        Number(sale.unit_price || 0).toLocaleString('fr-CD', { maximumFractionDigits: 2 }),
        Number(sale.total_amount || 0).toLocaleString('fr-CD', { maximumFractionDigits: 2 })
      ]
      : [String(index + 1), '', '', '', ''];
    for (const value of values) {
      const cell = row.insertCell();
      cell.textContent = value;
    }
    if (sale) total += Number(sale.total_amount || 0);
  }
  const wordsRow = body.insertRow();
  wordsRow.className = 'invoice-words-row';
  const wordsCell = wordsRow.insertCell();
  wordsCell.colSpan = 5;
  let amountWords;
  try {
    amountWords = amountInFrench(total, invoiceCurrency);
  } catch (error) {
    invoice.remove();
    showMessage(messageTarget, error.message, true);
    return;
  }
  wordsCell.textContent = `Nous disons : ${amountWords}`;
  const totalRow = body.insertRow();
  totalRow.className = 'invoice-total-row';
  const totalLabel = document.createElement('th');
  totalLabel.colSpan = 4;
  totalLabel.scope = 'row';
  totalLabel.textContent = 'TOTAL';
  totalRow.append(totalLabel);
  const totalCell = totalRow.insertCell();
  totalCell.textContent = formatMoney(total, invoiceCurrency);
  invoiceContent.append(table);
  invoice.append(invoiceContent);

  const invoiceFooter = document.createElement('footer');
  invoiceFooter.className = 'invoice-footer';
  const siteLink = document.createElement('a');
  siteLink.className = 'invoice-site-link';
  siteLink.href = publicSiteUrl;
  siteLink.target = '_blank';
  siteLink.rel = 'noopener noreferrer';
  const qrImage = document.createElement('img');
  qrImage.className = 'invoice-qr';
  qrImage.alt = 'Code QR vers le site BS GROUP';
  qrImage.src = new URL('./invoice-site-qr.svg', import.meta.url).href;
  const qrCaption = document.createElement('span');
  qrCaption.textContent = 'Scannez pour visiter notre site';
  siteLink.append(qrImage, qrCaption);
  const soldAt = new Date(sales[0].sold_at);
  const dateLine = document.createElement('p');
  dateLine.textContent = `Fait à Goma, le ${formatFrenchDate(soldAt)}`;
  const validatorLine = document.createElement('p');
  validatorLine.textContent = `Validé par : ${sales[0].sold_by_name || '—'}`;
  const printerName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || '—';
  const printerLine = document.createElement('p');
  printerLine.textContent = `Imprimé par « ${printerName} »`;
  const footerDetails = document.createElement('div');
  footerDetails.className = 'invoice-footer-details';
  footerDetails.append(dateLine, validatorLine, printerLine);
  invoiceFooter.append(siteLink, footerDetails);
  invoice.append(invoiceFooter);
  document.body.append(invoice);

  try {
    imagesToDecode.push(qrImage);
    await Promise.all(imagesToDecode.map((image) => image.decode()));
  } catch {
    invoice.remove();
    showMessage(messageTarget, 'Un élément visuel de la facture n’a pas pu être chargé.', true);
    return;
  }

  const removeInvoice = () => {
    document.body.classList.remove('printing-invoice');
    invoice.remove();
  };
  document.body.classList.add('printing-invoice');
  window.addEventListener('afterprint', removeInvoice, { once: true });
  window.print();
  window.setTimeout(removeInvoice, 60000);
}

function refreshProductSuggestions(inputEl, datalistEl, { inStockOnly = false } = {}) {
  if (!inputEl || !datalistEl) return;
  const query = normalizeProductName(inputEl.value);
  datalistEl.replaceChildren();
  if (!query) return;
  const startsWith = [];
  const contains = [];
  for (const product of products) {
    if (inStockOnly && Number(product.quantity) <= 0) continue;
    const name = normalizeProductName(product.name);
    if (name.startsWith(query)) startsWith.push(product);
    else if (name.includes(query)) contains.push(product);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'fr');
  startsWith.sort(byName);
  contains.sort(byName);
  for (const product of [...startsWith, ...contains]) {
    const option = document.createElement('option');
    option.value = product.name;
    option.label = product.sku ? `${product.sku} · ${product.quantity} ${product.unit}` : `${product.quantity} ${product.unit}`;
    datalistEl.append(option);
  }
}

function populateSaleProducts() {
  refreshProductSuggestions(saleProductInput, saleProductSuggestions, { inStockOnly: true });
  const selectedProduct = findSaleProduct();
  if (selectedProduct && saleUnitPriceInput.value.trim() === '') {
    saleUnitPriceInput.value = String(Number(selectedProduct.unit_price || 0));
    saleCurrencyControl.setCurrency(selectedProduct.price_currency || 'CDF');
  }
  renderSaleEstimate();
}

function findSaleProduct() {
  const enteredName = normalizeProductName(saleProductInput.value);
  if (!enteredName) return undefined;
  return products.find((product) => normalizeProductName(product.name) === enteredName)
    || products.find((product) => normalizeProductName(product.sku) === enteredName);
}

function renderSaleEstimate() {
  const product = findSaleProduct();
  const referenceUnitPrice = Number(product?.unit_price || 0);
  const saleCurrency = saleCurrencyControl.getCurrency();
  const unitPrice = Number(saleUnitPriceInput.value);
  const quantity = Math.max(0, Number(saleQuantityInput.value) || 0);
  const saleReferenceUnitPriceEl = document.querySelector('#sale-reference-unit-price');
  if (saleReferenceUnitPriceEl) saleReferenceUnitPriceEl.textContent = formatMoney(referenceUnitPrice, saleCurrency);
  saleTotal.textContent = formatMoney(Number.isFinite(unitPrice) ? unitPrice * quantity : 0, saleCurrency);
  saleAddButton.disabled = !profile || !saleProductInput.value.trim();
  renderSaleCart();
}

function addSaleCartItem() {
  const enteredName = saleProductInput.value.trim();
  const product = findSaleProduct();
  const quantity = Number(saleQuantityInput.value);
  const unitPrice = Number(saleUnitPriceInput.value);
  const currency = saleCurrencyControl.getCurrency();
  if (!enteredName) {
    showMessage(saleMessage, 'Saisissez le nom d’un article.', true);
    saleProductInput.focus();
    return;
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    showMessage(saleMessage, 'La quantité vendue doit être un nombre entier supérieur à zéro.', true);
    saleQuantityInput.focus();
    return;
  }
  if (!product || Number(product.quantity) <= 0) {
    saleInjectStockButton.hidden = !can('restock');
    showMessage(
      saleMessage,
      !can('restock')
        ? `« ${enteredName} » n’est pas en stock. Demandez à un administrateur ou gestionnaire de l’ajouter.`
        : `« ${enteredName} » n’est pas en stock. Cliquez sur « Injecter au stock » pour l’ajouter d’abord.`,
      true
    );
    return;
  }

  saleInjectStockButton.hidden = true;
  if (saleUnitPriceInput.value.trim() === '' || !Number.isFinite(unitPrice) || unitPrice < 0) {
    showMessage(saleMessage, 'Saisissez un prix unitaire valide.', true);
    saleUnitPriceInput.focus();
    return;
  }
  if (saleCart.length > 0 && saleCart[0].currency !== currency) {
    showMessage(
      saleMessage,
      `Une facture ne peut contenir qu’une seule devise (${saleCart[0].currency}). Validez la vente en cours ou choisissez ${saleCart[0].currency}.`,
      true
    );
    return;
  }

  const alreadyAdded = saleCart
    .filter((item) => item.inventoryId === product.id)
    .reduce((total, item) => total + item.quantity, 0);
  if (quantity > product.quantity - alreadyAdded) {
    showMessage(saleMessage, `Stock insuffisant pour « ${product.name} » : ${product.quantity - alreadyAdded} ${product.unit} disponible(s) pour cette vente.`, true);
    return;
  }

  saleCart.push({
    inventoryId: product.id,
    name: product.name,
    unit: product.unit,
    quantity,
    unitPrice,
    currency
  });
  renderSaleCart();
  saleProductInput.value = '';
  saleQuantityInput.value = '1';
  saleUnitPriceInput.value = '';
  saleCurrencyControl.setCurrency('CDF');
  const saleReferenceUnitPriceEl = document.querySelector('#sale-reference-unit-price');
  if (saleReferenceUnitPriceEl) saleReferenceUnitPriceEl.textContent = formatMoney(0, 'CDF');
  saleInjectStockButton.hidden = true;
  showMessage(saleMessage, `« ${product.name} » ajouté à la vente.`);
  renderSaleEstimate();
}

function injectSaleProductToStock() {
  const name = saleProductInput.value.trim();
  const quantity = Number(saleQuantityInput.value);
  if (!name) {
    showMessage(saleMessage, 'Saisissez le nom du produit avant de l’injecter au stock.', true);
    saleProductInput.focus();
    return;
  }
  if (!can('restock')) {
    showMessage(saleMessage, 'Vous n’avez pas accès à l’ajout rapide au stock.', true);
    return;
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    showMessage(saleMessage, 'La quantité vendue doit être un nombre entier supérieur à zéro.', true);
    saleQuantityInput.focus();
    return;
  }

  pendingSaleStockIntake = { name, quantity, company: companyKey };
  stockIntakeAlertMessage.textContent = `« ${name} » · ${quantity} unité(s) demandée(s) pour cette vente.`;
  stockIntakeAlert.hidden = false;
  saleInjectStockButton.hidden = true;
  if (!stockEntryDialog.open) stockEntryDialog.showModal();
  stockIntakeAddButton.focus();
}

function prefillProductFormFromSale() {
  if (!pendingSaleStockIntake || pendingSaleStockIntake.company !== companyKey) {
    clearPendingSaleStockIntake();
    showMessage(inventoryMessage, 'La demande de vente n’est plus disponible. Relancez l’ajout depuis le formulaire de vente.', true);
    return;
  }

  cancelEdit();
  productNameInput.value = pendingSaleStockIntake.name;
  productQuantityInput.value = String(pendingSaleStockIntake.quantity);
  productSkuInput.value = '';
  syncProductEntryMode();
  productForm.elements.unit.focus();
}

async function finishStockEntry(productName, successMessage) {
  const intake = pendingSaleStockIntake;
  const saleRequest = intake
    && intake.company === companyKey
    && normalizeProductName(intake.name) === normalizeProductName(productName)
    ? intake
    : null;
  if (saleRequest) clearPendingSaleStockIntake();

  if (!await loadProducts()) return;

  if (saleRequest) {
    saleProductInput.value = saleRequest.name;
    saleQuantityInput.value = String(saleRequest.quantity);
    const product = findSaleProduct();
    saleUnitPriceInput.value = product ? String(Number(product.unit_price || 0)) : '';
    saleCurrencyControl.setCurrency(product?.price_currency || 'CDF');
    saleInjectStockButton.hidden = true;
    renderSaleEstimate();
    showMessage(saleMessage, `« ${saleRequest.name} » est en stock. Cliquez sur « Ajouter un produit » pour poursuivre la vente.`);
  }
  showMessage(inventoryMessage, successMessage);
}

function clearPendingSaleStockIntake() {
  pendingSaleStockIntake = null;
  stockIntakeAlert.hidden = true;
  stockIntakeAlertMessage.textContent = '';
  saleInjectStockButton.hidden = true;
}

function resetSaleForm() {
  saleForm.reset();
  saleQuantityInput.value = '1';
  saleUnitPriceInput.value = '';
  saleCurrencyControl.setCurrency('CDF');
  const saleReferenceUnitPriceEl = document.querySelector('#sale-reference-unit-price');
  if (saleReferenceUnitPriceEl) saleReferenceUnitPriceEl.textContent = formatMoney(0, 'CDF');
  saleInjectStockButton.hidden = true;
  renderSaleEstimate();
}

function normalizeProductName(value) {
  return String(value || '').trim().toLocaleLowerCase('fr');
}

function renderSaleCart() {
  saleCartSection.hidden = saleCart.length === 0;
  saleCartRows.replaceChildren();
  saleSubmitButton.disabled = saleCart.length === 0 || !profile;
  let total = 0;

  saleCart.forEach((item, index) => {
    const row = document.createElement('tr');
    const isEditing = editingCartIndex === index;
    const lineTotal = item.quantity * item.unitPrice;
    if (!item.credit) total += lineTotal;

    addCell(row, item.name);

    const quantityCell = document.createElement('td');
    if (isEditing) {
      const qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.min = '1';
      qtyInput.step = '1';
      qtyInput.value = item.quantity;
      qtyInput.dataset.cartQty = String(index);
      qtyInput.style.width = '80px';
      quantityCell.append(qtyInput, ` ${item.unit}`);
    } else {
      quantityCell.textContent = `${item.quantity} ${item.unit}`;
    }
    row.append(quantityCell);

    const priceCell = document.createElement('td');
    if (isEditing) {
      const priceInput = document.createElement('input');
      priceInput.type = 'number';
      priceInput.min = '0';
      priceInput.step = 'any';
      priceInput.value = item.unitPrice;
      priceInput.dataset.cartPrice = String(index);
      priceInput.style.width = '110px';
      priceCell.append(priceInput, ` ${item.currency}`);
    } else {
      priceCell.textContent = formatMoney(item.unitPrice, item.currency);
    }
    row.append(priceCell);

    addCell(row, formatMoney(lineTotal, item.currency));

    const actionCell = document.createElement('td');
    if (item.credit) {
      const badge = document.createElement('span');
      badge.className = 'credit-sale-badge';
      badge.textContent = `✓ Validé à crédit${item.clientName ? ` — ${item.clientName}` : ''}`;
      actionCell.append(badge);
    } else if (isEditing) {
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      actions.append(
        createActionButton('Enregistrer', 'save-sale-cart', String(index), `Enregistrer les modifications de ${item.name}`),
        createActionButton('Annuler', 'cancel-sale-cart', String(index), `Annuler les modifications de ${item.name}`)
      );
      actionCell.append(actions);
    } else {
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      const editButton = createActionButton('Modifier', 'edit-sale-cart', String(index), `Modifier ${item.name}`);
      editButton.classList.add('cart-hover-button');
      const creditButton = createActionButton('Valider à crédit', 'credit-sale-cart', String(index), `Valider ${item.name} à crédit`);
      creditButton.classList.add('cart-hover-button');
      const removeButton = createActionButton('Retirer', 'remove-sale', String(index), `Retirer ${item.name} de la vente`);
      removeButton.classList.add('cart-hover-button');
      actions.append(editButton, creditButton, removeButton);
      actionCell.append(actions);
    }
    row.append(actionCell);
    saleCartRows.append(row);
  });
  saleCartTotal.textContent = formatMoney(total, saleCart.find((item) => !item.credit)?.currency || saleCart[0]?.currency || 'CDF');
}

function renderCreditZones() {
  creditZonesList.replaceChildren();
  creditZonePreview.replaceChildren();
  creditZonePreview.hidden = true;
  const showPaid = Boolean(creditShowPaidCheckbox?.checked);
  const visibleZones = creditZones
    .map((zone, zoneIndex) => ({ zone, zoneIndex }))
    .filter(({ zone }) => creditZoneMatchesCompany(zone)
      && (showPaid || creditZoneRemaining(zone) > 0));
  creditSalesEmpty.hidden = visibleZones.length > 0;
  creditSalesEmpty.textContent = showPaid
    ? 'Aucune vente à crédit enregistrée.'
    : 'Aucune vente à crédit en cours.';

  for (const { zone, zoneIndex } of visibleZones) {
    const zoneEl = document.createElement('article');
    zoneEl.className = 'credit-zone';
    const remaining = creditZoneRemaining(zone);
    const status = creditZoneStatus(zone);

    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(zone.date) ? formatDateOnly(zone.date) : zone.date;
    const summary = document.createElement('button');
    summary.type = 'button';
    summary.className = 'credit-zone-summary';
    summary.dataset.action = 'toggle-credit-zone';
    summary.dataset.id = String(zoneIndex);
    summary.setAttribute('aria-expanded', 'false');
    const summaryText = document.createElement('span');
    summaryText.textContent = `${displayDate}${zone.time ? ` à ${zone.time}` : ''} · Client : ${zone.client || '—'}${zone.phone ? ` · Tél. : ${zone.phone}` : ''}`;
    summary.append(summaryText, createCreditStatusBadge(status));
    zoneEl.append(summary);

    const detail = document.createElement('div');
    detail.className = 'credit-zone-detail';
    detail.hidden = true;

    const detailHeader = document.createElement('div');
    detailHeader.className = 'credit-zone-detail-header';
    const actions = document.createElement('div');
    actions.className = 'credit-zone-actions';
    if (remaining > 0 && can('credit_sales')) {
      const payFullButton = createActionButton('Payer tout', 'pay-full-credit-zone', String(zoneIndex), `Payer tout le reste de la vente du ${displayDate}`);
      payFullButton.classList.add('credit-pay-full-button');
      const payPartialButton = createActionButton('Paiement partiel', 'pay-partial-credit-zone', String(zoneIndex), `Enregistrer un paiement partiel pour la vente du ${displayDate}`);
      payPartialButton.classList.add('credit-pay-partial-button');
      actions.append(payFullButton, payPartialButton);
    }
    const printButton = createActionButton('Imprimer', 'print-credit-zone', String(zoneIndex), `Imprimer la zone du ${displayDate}`);
    actions.append(printButton);
    detailHeader.append(actions);
    detail.append(detailHeader);

    const tableScroll = document.createElement('div');
    tableScroll.className = 'table-scroll';
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const label of ['Produit', 'Quantité', 'Prix unitaire', 'Total', 'Statut']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = document.createElement('tbody');
    for (const line of zone.lines) {
      const row = document.createElement('tr');
      addCell(row, line.article);
      addCell(row, line.unit ? `${line.quantity} ${line.unit}` : String(line.quantity));
      addCell(row, formatMoney(line.unitPrice, line.currency));
      addCell(row, formatMoney(line.total, line.currency));
      addCell(row, line.credit ? `Crédit${line.client ? ` — ${line.client}` : ''}` : 'Payé');
      tbody.append(row);
    }
    table.append(thead, tbody);
    tableScroll.append(table);
    detail.append(tableScroll);

    const footer = document.createElement('div');
    footer.className = 'credit-zone-footer';
    footer.textContent = `Total : ${formatMoney(zone.totalDue, zone.currency)} · Payé : ${formatMoney(zone.paid, zone.currency)} · Reste : ${formatMoney(remaining, zone.currency)}`;
    detail.append(footer);

    const history = document.createElement('div');
    history.className = 'credit-payment-history';
    const historyTitle = document.createElement('p');
    historyTitle.className = 'credit-payment-history-title';
    historyTitle.textContent = 'Historique des paiements';
    history.append(historyTitle);
    const payments = zone.payments || [];
    if (payments.length) {
      const list = document.createElement('ul');
      for (const payment of [...payments].reverse()) {
        const item = document.createElement('li');
        const displayPaymentDate = /^\d{4}-\d{2}-\d{2}$/.test(payment.date) ? formatDateOnly(payment.date) : payment.date;
        item.textContent = `${displayPaymentDate}${payment.time ? ` à ${payment.time}` : ''} · ${formatMoney(payment.amount, payment.currency || 'USD')}${payment.user ? ` · ${payment.user}` : ''}`;
        list.append(item);
      }
      history.append(list);
    } else {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Aucun paiement enregistré.';
      history.append(empty);
    }
    detail.append(history);
    zoneEl.append(detail);

    creditZonesList.append(zoneEl);
  }
  creditZonesList.append(creditZonePreview);
  const activeZones = activeCreditZones();
  creditSalesTotal.textContent = activeZones.length
    ? `Total des crédits en cours — Reste à payer : ${formatCurrencyTotals(activeZones, (z) => creditZoneRemaining(z), (z) => z.currency)}`
    : '';
  renderDashboard();
}

let activeCreditPaymentZoneIndex = null;
let creditPreviewSummary = null;
let creditPreviewFollowing = false;

function hideCreditZonePreview() {
  creditZonePreview.hidden = true;
  creditZonePreview.replaceChildren();
  creditPreviewSummary = null;
  creditPreviewFollowing = false;
}

function moveCreditZonePreview(clientX, clientY) {
  const gap = 16;
  const previewWidth = creditZonePreview.offsetWidth;
  const previewHeight = creditZonePreview.offsetHeight;
  let left = clientX + gap;
  let top = clientY + gap;
  if (left + previewWidth > window.innerWidth - 8) left = clientX - previewWidth - gap;
  if (top + previewHeight > window.innerHeight - 8) top = clientY - previewHeight - gap;
  creditZonePreview.style.left = `${Math.max(8, left)}px`;
  creditZonePreview.style.top = `${Math.max(8, top)}px`;
}

function showCreditZonePreview(detail, summary, event) {
  const clone = detail.cloneNode(true);
  clone.hidden = false;
  creditZonePreview.replaceChildren(clone);
  creditZonePreview.hidden = false;
  creditPreviewSummary = summary;
  creditPreviewFollowing = true;
  if (event) moveCreditZonePreview(event.clientX, event.clientY);
}

creditZonesList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.action === 'toggle-credit-zone') {
    const zoneEl = button.closest('.credit-zone');
    const detail = zoneEl?.querySelector('.credit-zone-detail');
    if (!detail) return;
    const willOpen = detail.hidden;
    if (willOpen) {
      creditZonesList.querySelectorAll('.credit-zone > .credit-zone-detail').forEach((item) => { item.hidden = true; });
      creditZonesList.querySelectorAll('.credit-zone > .credit-zone-summary').forEach((item) => { item.setAttribute('aria-expanded', 'false'); });
      hideCreditZonePreview();
    }
    detail.hidden = !willOpen;
    button.setAttribute('aria-expanded', String(willOpen));
    if (!willOpen && creditPreviewSummary === button) hideCreditZonePreview();
    return;
  }
  const zoneIndex = Number(button.dataset.id);
  if (button.dataset.action === 'pay-full-credit-zone' || button.dataset.action === 'pay-partial-credit-zone') {
    const zone = creditZones[zoneIndex];
    if (!zone || !can('credit_sales')) return;
    if (button.dataset.action === 'pay-full-credit-zone') {
      void applyCreditPayment(zoneIndex, creditZoneRemaining(zone), creditSalesMessage);
      return;
    }
    activeCreditPaymentZoneIndex = zoneIndex;
    const remaining = creditZoneRemaining(zone);
    creditPaymentTotal.textContent = formatMoney(zone.totalDue, zone.currency);
    creditPaymentPaid.textContent = formatMoney(zone.paid, zone.currency);
    creditPaymentRemaining.textContent = formatMoney(remaining, zone.currency);
    creditPaymentAmount.value = '';
    creditPaymentAmount.max = String(remaining);
    showMessage(creditPaymentMessage, '');
    creditPaymentDialog.showModal();
    creditPaymentAmount.focus();
    return;
  }
  if (button.dataset.action !== 'print-credit-zone') return;
  const zone = creditZones[zoneIndex];
  if (!zone) return;
  const logoUrl = companyLogoForCompanyKey(companyKey);
  const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(zone.date) ? formatDateOnly(zone.date) : zone.date;
  const table = document.createElement('table');
  table.setAttribute('border', '1');
  table.setAttribute('cellpadding', '5');
  table.setAttribute('cellspacing', '0');
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const label of ['Produit', 'Quantité', 'Prix unitaire', 'Total', 'Statut']) {
    const th = document.createElement('th');
    th.textContent = label;
    headRow.append(th);
  }
  thead.append(headRow);
  table.append(thead);
  const tbody = document.createElement('tbody');
  for (const line of zone.lines) {
    const row = document.createElement('tr');
    for (const value of [
      line.article,
      line.unit ? `${line.quantity} ${line.unit}` : String(line.quantity),
      formatMoney(line.unitPrice, line.currency),
      formatMoney(line.total, line.currency),
      line.credit ? `Crédit${line.client ? ` — ${line.client}` : ''}` : 'Payé'
    ]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    tbody.append(row);
  }
  table.append(tbody);
  const content = document.createElement('div');
  const heading = document.createElement('div');
  heading.style.textAlign = 'center';
  heading.style.marginBottom = '20px';
  const logo = document.createElement('img');
  logo.src = logoUrl;
  logo.alt = company.name;
  logo.style.maxHeight = '80px';
  logo.style.marginBottom = '10px';
  const docTitle = document.createElement('h2');
  docTitle.style.margin = '5px 0';
  docTitle.textContent = 'Vente à crédit';
  heading.append(logo, docTitle);
  content.append(heading);
  const infos = [
    ['Entreprise', company.name],
    ['Date', zone.time ? `${displayDate} à ${zone.time}` : displayDate],
    ['Client', zone.client || '—'],
    ['Téléphone', zone.phone || '—'],
    ['Validé par', zone.user || '—']
  ];
  for (const [label, value] of infos) {
    const p = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = `${label} : `;
    p.append(strong, document.createTextNode(value));
    content.append(p);
  }
  content.append(table);
  const totals = document.createElement('p');
  totals.style.marginTop = '15px';
  totals.style.fontWeight = 'bold';
  totals.textContent = `Total à payer : ${formatMoney(zone.totalDue, zone.currency)} · Payé : ${formatMoney(zone.paid, zone.currency)} · Reste à payer : ${formatMoney(zone.remaining, zone.currency)}`;
  content.append(totals);
  creditZonePrintContent.replaceChildren(content);
  creditZonePrintDialog.showModal();
});

creditZonesList.addEventListener('mouseover', (event) => {
  const summary = event.target.closest('.credit-zone-summary');
  if (!summary || summary.getAttribute('aria-expanded') === 'true') return;
  const detail = summary.closest('.credit-zone')?.querySelector('.credit-zone-detail');
  if (detail) showCreditZonePreview(detail, summary, event);
});
creditZonesList.addEventListener('mousemove', (event) => {
  if (creditZonePreview.hidden) return;
  if (event.target.closest?.('.credit-zone-preview')) {
    creditPreviewFollowing = false;
    return;
  }
  if (creditPreviewFollowing && creditPreviewSummary?.contains(event.target)) {
    moveCreditZonePreview(event.clientX, event.clientY);
  }
});
creditZonesList.addEventListener('mouseout', (event) => {
  const summary = event.target.closest('.credit-zone-summary');
  const inPreview = event.target.closest('.credit-zone-preview');
  if (inPreview) {
    if (event.relatedTarget && creditPreviewSummary?.contains(event.relatedTarget)) return;
    hideCreditZonePreview();
    return;
  }
  if (summary && summary === creditPreviewSummary) creditPreviewFollowing = false;
});
document.addEventListener('mousemove', (event) => {
  if (creditZonePreview.hidden || creditPreviewFollowing) return;
  if (event.target.closest?.('.credit-zone-preview')) return;
  if (creditPreviewSummary?.contains(event.target)) return;
  const grace = 32;
  const rect = creditZonePreview.getBoundingClientRect();
  if (event.clientX >= rect.left - grace && event.clientX <= rect.right + grace && event.clientY >= rect.top - grace && event.clientY <= rect.bottom + grace) return;
  const summaryRect = creditPreviewSummary?.getBoundingClientRect();
  if (summaryRect && event.clientX >= summaryRect.left - grace && event.clientX <= summaryRect.right + grace && event.clientY >= summaryRect.top - grace && event.clientY <= summaryRect.bottom + grace) return;
  hideCreditZonePreview();
});

creditZonePrintConfirmButton.addEventListener('click', () => {
  const closePrintDialog = () => {
    if (creditZonePrintDialog.open) creditZonePrintDialog.close();
  };
  window.addEventListener('afterprint', closePrintDialog, { once: true });
  printDocumentContent(creditZonePrintContent);
});

creditPaymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (activeCreditPaymentZoneIndex === null) return;
  const raw = creditPaymentAmount.value.trim();
  const amount = Number(raw);
  if (!raw || !Number.isFinite(amount) || amount <= 0) {
    showMessage(creditPaymentMessage, 'Le montant payé doit être supérieur à 0.', true);
    creditPaymentAmount.focus();
    return;
  }
  const zone = creditZones[activeCreditPaymentZoneIndex];
  if (!zone) return;
  const remaining = creditZoneRemaining(zone);
  if (amount > remaining) {
    showMessage(creditPaymentMessage, `Le montant ne peut pas dépasser le reste à payer (${formatMoney(remaining, zone.currency)}).`, true);
    creditPaymentAmount.focus();
    return;
  }
  const ok = await applyCreditPayment(activeCreditPaymentZoneIndex, amount, creditPaymentMessage);
  if (ok) {
    activeCreditPaymentZoneIndex = null;
    creditPaymentDialog.close();
    showMessage(creditSalesMessage, creditPaymentMessage.textContent, creditPaymentMessage.classList.contains('is-error'));
  }
});

creditShowPaidCheckbox.addEventListener('change', renderCreditZones);

function clearSaleCart() {
  saleCart = [];
  editingCartIndex = null;
  creditCartIndex = null;
  renderSaleCart();
}

function renderProducts() {
  const search = searchInput.value.trim().toLocaleLowerCase('fr');
  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.sku} ${product.batch}`.toLocaleLowerCase('fr').includes(search)
  );

  stockRows.replaceChildren();
  emptyState.hidden = products.length > 0;
  noResults.hidden = products.length === 0 || filteredProducts.length > 0;

  for (const product of filteredProducts) {
    const row = document.createElement('tr');
    addCell(row, product.name);
    addCell(row, [product.sku, product.batch].filter(Boolean).join(' · ') || '—');
    addCell(row, formatDateOnly(product.expiry));

    const quantityCell = document.createElement('td');
    if (!can('edit_stock')) {
      quantityCell.textContent = `${product.quantity} ${product.unit}`;
    } else {
      const quantityControl = document.createElement('div');
      quantityControl.className = 'quantity-control';
      quantityControl.append(
        createActionButton('−', 'decrease', product.id, 'Retirer une unité'),
        Object.assign(document.createElement('span'), { textContent: `${product.quantity} ${product.unit}` }),
        createActionButton('+', 'increase', product.id, 'Ajouter une unité')
      );
      quantityCell.append(quantityControl);
    }
    row.append(quantityCell);
    addCell(row, formatMoney(product.unit_price, product.price_currency));

    const statusCell = document.createElement('td');
    const status = document.createElement('span');
    const isLow = product.quantity <= product.threshold;
    status.className = isLow ? 'stock-status low' : 'stock-status';
    status.textContent = isLow ? 'À réapprovisionner' : 'Disponible';
    statusCell.append(status);
    row.append(statusCell);

    const actionCell = document.createElement('td');
    if (can('edit_stock')) {
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      actions.append(
        createActionButton('Modifier', 'edit', product.id, `Modifier ${product.name}`),
        createActionButton('Supprimer', 'remove', product.id, `Supprimer ${product.name}`)
      );
      actionCell.append(actions);
    }
    row.append(actionCell);
    stockRows.append(row);
  }
  renderDashboard();
}

function stockAlertSummary() {
  const today = currentLubumbashiDate();
  let expired = 0;
  let expiry = 0;
  let lowStock = 0;
  for (const product of products) {
    if (product.expiry) {
      if (product.expiry < today) expired += 1;
      else if (product.expiry <= addMonthsToDate(today, Number(product.expiry_alert_months) || 1)) expiry += 1;
    }
    if (Number(product.quantity) <= Number(product.threshold)) lowStock += 1;
  }
  return { expired, expiry, lowStock, total: expired + expiry + lowStock };
}

function renderDashboard() {
  if (!dashboardProductsCount) return;
  dashboardContext.textContent = `${company.name} · ${organisationName}`;
  dashboardProductsCount.textContent = String(products.length);
  dashboardStockMeta.textContent = `${products.length} produit(s) chargé(s)`;

  const alerts = stockAlertSummary();
  dashboardAlertsCount.textContent = String(alerts.total);
  dashboardAlertsMeta.textContent = alerts.total
    ? `Expirés ${alerts.expired} · Proches ${alerts.expiry} · Bas ${alerts.lowStock}`
    : 'Aucune alerte';

  dashboardSalesCount.textContent = String(currentSales.length);
  dashboardSalesTotal.textContent = `Total : ${formatCurrencyTotals(currentSales, (sale) => sale.total_amount, (sale) => sale.currency)}`;

  dashboardFinanceCount.textContent = String(currentFinanceSales.length);
  dashboardFinanceTotal.textContent = `Total : ${formatCurrencyTotals(currentFinanceSales, (sale) => sale.total_amount, (sale) => sale.currency)}`;

  dashboardInvoicesCount.textContent = String(currentInvoices.length);
  dashboardInvoicesMeta.textContent = currentInvoices.length ? `${currentInvoices.length} facture(s) chargée(s)` : 'Ouvrir pour charger';

  const activeCredits = activeCreditZones();
  const remainingCredit = formatCurrencyTotals(activeCredits, (zone) => creditZoneRemaining(zone), (zone) => zone.currency);
  dashboardCreditCount.textContent = String(activeCredits.length);
  dashboardCreditTotal.textContent = `Reste : ${remainingCredit}`;

  const financeCard = document.querySelector('#dashboard-finance-card');
  if (financeCard) financeCard.hidden = !can('manage_finance');
  const invoicesCard = document.querySelector('#dashboard-invoices-card');
  if (invoicesCard) invoicesCard.hidden = !can('manage_invoices');
  const creditCard = document.querySelector('#dashboard-credit-card');
  if (creditCard) creditCard.hidden = !canViewCreditSales();
}

for (const button of document.querySelectorAll('[data-dashboard-open]')) {
  button.addEventListener('click', () => {
    const target = button.dataset.dashboardOpen;
    if (target === 'inventory') {
      inventoryList.hidden = false;
      inventoryTrash.hidden = true;
      inventoryDialog.showModal();
      return;
    }
    if (target === 'alerts') {
      stockAlerts.hidden = false;
      stockAlerts.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      renderStockAlerts();
      return;
    }
    if (target === 'sales') {
      document.querySelector('.sales-history')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (target === 'finance' && can('manage_finance')) {
      openFinanceButton.click();
      return;
    }
    if (target === 'invoices' && can('manage_invoices')) {
      openInvoiceManagementButton.click();
      return;
    }
    if (target === 'credit' && canViewCreditSales()) {
      openCreditSalesButton.click();
    }
  });
}

function renderStockAlerts() {
  stockAlertList.replaceChildren();
  stockAlertExpiryList.replaceChildren();
  const today = currentLubumbashiDate();
  const stockItems = [];
  const expiredItems = [];
  const expiryItems = [];

  for (const product of products) {
    if (product.expiry) {
      if (product.expiry < today) {
        expiredItems.push({
          type: 'expired',
          expiry: product.expiry,
          message: `Date d’expiration dépassée : ${product.name} — Quantité : ${product.quantity} ${product.unit} — Expiré le ${formatDateOnly(product.expiry)}.`
        });
      } else {
        const alertMonths = Number(product.expiry_alert_months) || 1;
        if (product.expiry <= addMonthsToDate(today, alertMonths)) {
          expiryItems.push({
            type: 'expiry',
            expiry: product.expiry,
            message: `Date d’expiration proche : ${product.name} — Quantité : ${product.quantity} ${product.unit} — Expire le ${formatDateOnly(product.expiry)}.`
          });
        }
      }
    }

    if (Number(product.quantity) <= Number(product.threshold)) {
      stockItems.push({
        type: 'low-stock',
        message: `Presque à court de stock : ${product.name} — Quantité : ${product.quantity} ${product.unit}.`
      });
    }
  }

  expiredItems.sort((a, b) => String(a.expiry).localeCompare(String(b.expiry)));
  expiryItems.sort((a, b) => String(a.expiry).localeCompare(String(b.expiry)));

  for (const alert of stockItems) {
    const item = document.createElement('li');
    item.className = `stock-alert stock-alert-${alert.type}`;
    item.textContent = alert.message;
    stockAlertList.append(item);
  }
  const allExpiryAlerts = [...expiredItems, ...expiryItems];
  for (const alert of allExpiryAlerts) {
    const item = document.createElement('li');
    item.className = `stock-alert stock-alert-${alert.type}`;
    item.textContent = alert.message;
    stockAlertExpiryList.append(item);
  }

  if (stockAlertsStockCount) stockAlertsStockCount.textContent = String(stockItems.length);
  if (stockAlertsExpiryCount) stockAlertsExpiryCount.textContent = String(allExpiryAlerts.length);
  if (stockAlertsStockEmpty) stockAlertsStockEmpty.hidden = stockItems.length > 0;
  if (stockAlertsExpiryEmpty) stockAlertsExpiryEmpty.hidden = allExpiryAlerts.length > 0;
  stockAlerts.hidden = stockItems.length === 0 && allExpiryAlerts.length === 0;
  renderDashboard();
}

async function loadRestockProducts() {
  restockRows.replaceChildren();
  restockEmptyState.hidden = true;
  showMessage(restockMessage, 'Chargement des alertes…');
  const lowStockProducts = products.filter((p) => Number(p.quantity) <= Number(p.threshold));
  if (lowStockProducts.length === 0) {
    restockEmptyState.hidden = false;
    showMessage(restockMessage, '');
    return;
  }
  for (const product of lowStockProducts) {
    addRestockRow(product);
  }
  restockSelectAll.checked = false;
  showMessage(restockMessage, `${lowStockProducts.length} produit(s) en alerte.`);
}

function addRestockRow(product) {
  const row = document.createElement('tr');
  row.dataset.productId = product.id;

  const checkboxCell = document.createElement('td');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.dataset.productId = product.id;
  checkbox.dataset.restockQty = '';
  checkboxCell.append(checkbox);
  row.append(checkboxCell);

  addCell(row, product.name);
  addCell(row, product.sku || product.batch || '—');
  addCell(row, `${product.quantity} ${product.unit}`);
  addCell(row, product.threshold);

  const qtyCell = document.createElement('td');
  const qtyInput = document.createElement('input');
  qtyInput.type = 'number';
  qtyInput.min = '1';
  qtyInput.step = '1';
  qtyInput.value = Math.max(1, Number(product.threshold) - Number(product.quantity) + 1);
  qtyInput.dataset.restockQty = '';
  qtyInput.style.width = '100px';
  qtyCell.append(qtyInput);
  row.append(qtyCell);

  const actionCell = document.createElement('td');
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.textContent = 'Retirer';
  removeBtn.dataset.action = 'remove-restock';
  removeBtn.className = 'quiet-button';
  removeBtn.style.padding = '4px 8px';
  removeBtn.style.fontSize = '0.75rem';
  actionCell.append(removeBtn);
  row.append(actionCell);

  restockRows.append(row);
}

function addCustomRestockRow() {
  const row = document.createElement('tr');
  row.dataset.custom = 'true';

  const checkboxCell = document.createElement('td');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.dataset.custom = 'true';
  checkboxCell.append(checkbox);
  row.append(checkboxCell);

  const nameCell = document.createElement('td');
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'Nom du produit';
  nameInput.setAttribute('list', 'restock-product-suggestions');
  nameInput.setAttribute('autocomplete', 'off');
  nameInput.required = true;
  nameInput.style.width = '180px';
  nameInput.addEventListener('input', () => {
    refreshProductSuggestions(nameInput, restockProductSuggestions);
  });
  nameCell.append(nameInput);
  row.append(nameCell);

  const refCell = document.createElement('td');
  const refInput = document.createElement('input');
  refInput.type = 'text';
  refInput.placeholder = 'Référence / Lot';
  refInput.style.width = '140px';
  refCell.append(refInput);
  row.append(refCell);

  const stockCell = document.createElement('td');
  stockCell.textContent = '—';
  row.append(stockCell);

  const thresholdCell = document.createElement('td');
  const thresholdInput = document.createElement('input');
  thresholdInput.type = 'number';
  thresholdInput.min = '0';
  thresholdInput.step = '1';
  thresholdInput.value = '5';
  thresholdInput.style.width = '80px';
  thresholdCell.append(thresholdInput);
  row.append(thresholdCell);

  const qtyCell = document.createElement('td');
  const qtyInput = document.createElement('input');
  qtyInput.type = 'number';
  qtyInput.min = '1';
  qtyInput.step = '1';
  qtyInput.value = '10';
  qtyInput.dataset.restockQty = '';
  qtyInput.style.width = '100px';
  qtyCell.append(qtyInput);
  row.append(qtyCell);

  const actionCell = document.createElement('td');
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.textContent = 'Retirer';
  removeBtn.dataset.action = 'remove-restock';
  removeBtn.className = 'quiet-button';
  removeBtn.style.padding = '4px 8px';
  removeBtn.style.fontSize = '0.75rem';
  actionCell.append(removeBtn);
  row.append(actionCell);

  restockRows.append(row);
  restockEmptyState.hidden = true;
}

function updateRestockEmptyState() {
  const rows = restockRows.querySelectorAll('tr');
  restockEmptyState.hidden = rows.length > 0;
}

function printRestockSelection() {
  const selectedRows = restockRows.querySelectorAll('tr input[type="checkbox"]:checked');
  if (selectedRows.length === 0) {
    showMessage(restockMessage, 'Cochez au moins un produit à imprimer.', true);
    return;
  }
  const logoUrl = companyLogoForCompanyKey(companyKey);
  const userName = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Utilisateur';
  const now = new Date();
  const dateStr = now.toLocaleDateString('fr-FR', { timeZone: 'Africa/Lubumbashi', day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Lubumbashi', hour: '2-digit', minute: '2-digit' });
  const dateISO = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lubumbashi' });
  let printContent = '<div style="text-align:center;margin-bottom:20px">';
  printContent += `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(company.name)}" style="max-height:80px;margin-bottom:10px">`;
  printContent += '<h2 style="margin:5px 0">Bon de ravitaillement</h2>';
  printContent += '</div>';
  printContent += `<p><strong>Entreprise :</strong> ${escapeHtml(company.name)}</p>`;
  printContent += `<p><strong>Date :</strong> ${dateStr} à ${timeStr}</p>`;
  printContent += `<p><strong>Validé par :</strong> ${escapeHtml(userName)}</p>`;
  printContent += '<table border="1" cellpadding="5" cellspacing="0" style="border-collapse:collapse;width:100%;margin-top:15px">';
  printContent += '<thead><tr><th>Article</th><th>Référence / Lot</th><th>Stock actuel</th><th>Seuil</th><th>Qté à ravitailler</th></tr></thead><tbody>';
  selectedRows.forEach((checkbox) => {
    const row = checkbox.closest('tr');
    const cells = row.querySelectorAll('td');
    const name = row.dataset.custom ? row.querySelector('input[type="text"]').value : cells[1].textContent;
    const ref = row.dataset.custom ? row.querySelectorAll('input[type="text"]')[1].value : cells[2].textContent;
    const stock = row.dataset.custom ? '—' : cells[3].textContent;
    const threshold = row.dataset.custom ? row.querySelector('input[type="number"]').value : cells[4].textContent;
    const qty = row.querySelector('input[data-restock-qty]').value;
    printContent += `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(ref)}</td><td>${escapeHtml(stock)}</td><td>${escapeHtml(threshold)}</td><td>${escapeHtml(qty)}</td></tr>`;
  });
  printContent += '</tbody></table>';

  const history = readLocalStorageArray(RESTOCK_HISTORY_STORAGE_KEY);
  selectedRows.forEach((checkbox) => {
    const row = checkbox.closest('tr');
    const qtyInput = row.querySelector('input[data-restock-qty]');
    const name = row.dataset.custom ? row.querySelector('input[type="text"]').value : row.querySelectorAll('td')[1].textContent;
    history.push({
      date: dateISO,
      time: timeStr,
      company: company.name,
      article: name,
      quantity: qtyInput ? qtyInput.value : '',
      user: userName
    });
  });
  writeLocalStorageArray(
    RESTOCK_HISTORY_STORAGE_KEY,
    history,
    RESTOCK_HISTORY_LIMIT,
    restockHistoryMessage,
    'Historique de ravitaillement plein : nouveaux enregistrements impossibles.'
  );

  restockPrintContent.innerHTML = printContent;
  restockPrintDialog.showModal();
}

restockPrintConfirmButton.addEventListener('click', () => {
  const closePrintDialog = () => {
    if (restockPrintDialog.open) restockPrintDialog.close();
  };
  window.addEventListener('afterprint', closePrintDialog, { once: true });
  printDocumentContent(restockPrintContent);
});

let currentFinanceSales = [];

function financeDateBounds(period) {
  const tz = 'Africa/Lubumbashi';
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const y = Number(fields.year);
  const m = Number(fields.month);
  const d = Number(fields.day);

  let start, end;
  if (period === 'day') {
    start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
    end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  } else if (period === 'week') {
    const dayOfWeek = now.getUTCDay();
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    start = new Date(Date.UTC(y, m - 1, d - mondayOffset, 0, 0, 0));
    end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  } else if (period === 'month') {
    start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
    end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  } else if (period === 'year') {
    start = new Date(Date.UTC(y, 0, 1, 0, 0, 0));
    end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

let financeLoadRequestId = 0;

async function loadFinance(financeRange = activeFinanceRange) {
  if (sessionExpiredHandled || !financeRange) return false;
  const requestId = ++financeLoadRequestId;
  const salesRange = financeRange;
  const salesCompany = companyKey;
  const pageSize = 1000;
  const sales = [];
  showMessage(financeMessage, 'Chargement des ventes…');

  for (let offset = 0; ; offset += pageSize) {
    let financeQuery = supabase
      .from('sales')
      .select('id, company, item_name, quantity, unit_price, total_amount, currency, sold_at, sold_by_name, sale_batch_id, batch_position')
      .is('voided_at', null)
      .is('invoice_archived_at', null)
      .gte('sold_at', salesRange.start)
      .lt('sold_at', salesRange.end)
      .order('sold_at', { ascending: false })
      .order('sale_batch_id', { ascending: false })
      .order('batch_position', { ascending: true })
      .range(offset, offset + pageSize - 1);
    financeQuery = await applyCompanyScope(financeQuery, salesCompany);
    if (requestId !== financeLoadRequestId) return false;
    const { data, error } = await financeQuery;
    if (requestId !== financeLoadRequestId) return false;
    if (error) {
      showMessage(financeMessage, salesManagementErrorMessage(error), true);
      return false;
    }

    sales.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  currentFinanceSales = sales;
  renderFinanceRows(sales, salesRange);
  void loadFinancePeriodSummary(salesRange);
  showMessage(financeMessage, '');
  return true;
}

function renderFinanceRows(sales, salesRange) {
  financeRows.replaceChildren();
  financeEmptyState.hidden = sales.length > 0;
  financePeriodLabel.textContent = salesRange.label;
  financePeriodTotal.textContent = formatCurrencyTotals(
    sales,
    (sale) => sale.total_amount,
    (sale) => sale.currency
  );
  for (const sale of sales) {
    const row = document.createElement('tr');
    addCell(row, formatSaleDateTime(sale.sold_at));
    addCell(row, sale.item_name);
    addCell(row, String(sale.quantity));
    addCell(row, formatMoney(sale.unit_price, sale.currency));
    addCell(row, formatMoney(sale.total_amount, sale.currency));
    addCell(row, sale.sold_by_name || '—');
    financeRows.append(row);
  }
  renderDashboard();
}

async function runFinanceFilter(seller, product) {
  financeFilterRows.replaceChildren();
  financeFilterResult.textContent = '';
  financeFilterTotal.textContent = '';
  const filtered = currentFinanceSales.filter((sale) => {
    const matchSeller = !seller || String(sale.sold_by_name || '').toLocaleLowerCase('fr').includes(seller.toLocaleLowerCase('fr'));
    const matchProduct = !product || String(sale.item_name || '').toLocaleLowerCase('fr').includes(product.toLocaleLowerCase('fr'));
    return matchSeller && matchProduct;
  });
  if (filtered.length === 0) {
    financeFilterResult.textContent = 'Aucune vente correspondante.';
    return;
  }
  let totalQty = 0;
  for (const sale of filtered) {
    const row = document.createElement('tr');
    addCell(row, formatSaleDateTime(sale.sold_at));
    addCell(row, sale.item_name);
    addCell(row, String(sale.quantity));
    addCell(row, formatMoney(sale.unit_price, sale.currency));
    addCell(row, formatMoney(sale.total_amount, sale.currency));
    addCell(row, sale.sold_by_name || '—');
    financeFilterRows.append(row);
    totalQty += Number(sale.quantity) || 0;
  }
  financeFilterResult.textContent = product
    ? `« ${product} » vendu ${filtered.length} fois.`
    : `${filtered.length} vente(s) trouvée(s).`;
  financeFilterTotal.textContent = `Quantité totale : ${totalQty} · Nombre de ventes : ${filtered.length} · Montant total : ${formatCurrencyTotals(filtered, (sale) => sale.total_amount, (sale) => sale.currency)}`;
}

function normalizeStockEstimateText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

function renderStockEstimate() {
  const query = normalizeStockEstimateText(stockEstimateSearch.value);
  const grouped = new Map();
  for (const product of products) {
    const quantity = Number(product.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const name = String(product.name || '').trim();
    const key = name.toLocaleLowerCase('fr');
    const priceRaw = product.unit_price;
    const hasPrice = priceRaw !== null && priceRaw !== undefined
      && String(priceRaw).trim() !== '' && Number.isFinite(Number(priceRaw));
    const unitPrice = hasPrice ? Number(priceRaw) : null;
    const currency = normalizeCurrency(product.price_currency);
    const unit = String(product.unit || '').trim();
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { name, quantity, unit, unitPrice, currency, hasPrice });
    } else {
      existing.quantity += quantity;
      if (!existing.unit && unit) existing.unit = unit;
      if (!existing.hasPrice && hasPrice) {
        existing.unitPrice = unitPrice;
        existing.currency = currency;
        existing.hasPrice = true;
      }
    }
  }

  const rate = Number(currentExchangeRate);
  const sortValue = (item) => item.estimated === null
    ? -1
    : item.currency === 'USD' && Number.isFinite(rate) && rate > 0
      ? item.estimated * rate
      : item.estimated;
  const items = [...grouped.values()]
    .map((item) => ({ ...item, estimated: item.hasPrice ? item.quantity * item.unitPrice : null }))
    .filter((item) => !query || normalizeStockEstimateText(item.name).includes(query))
    .sort((a, b) => sortValue(b) - sortValue(a) || a.name.localeCompare(b.name, 'fr'));

  const counted = items.filter((item) => item.hasPrice);
  const isFiltered = Boolean(query);
  stockEstimateTotalLabel.textContent = isFiltered ? 'Total pour les produits affichés' : 'Total estimé du stock';
  stockEstimateTotal.textContent = formatCurrencyTotals(counted, (item) => item.estimated, (item) => item.currency);
  stockEstimateRows.replaceChildren();
  stockEstimateEmpty.hidden = items.length > 0;
  if (items.length === 0) {
    stockEstimateEmpty.textContent = isFiltered
      ? 'Aucun produit en stock ne correspond à cette recherche.'
      : 'Aucun produit en stock.';
    return;
  }
  const frag = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement('tr');
    addCell(row, item.name);
    addCell(row, item.unit ? `${item.quantity} ${item.unit}` : String(item.quantity));
    if (item.hasPrice) {
      addCell(row, formatMoney(item.unitPrice, item.currency));
      addCell(row, formatMoney(item.estimated, item.currency));
    } else {
      addCell(row, 'prix de référence manquant');
      row.lastElementChild.className = 'stock-estimate-missing';
      addCell(row, '—');
    }
    frag.append(row);
  }
  stockEstimateRows.append(frag);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function currentLubumbashiDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Africa/Lubumbashi'
  }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function addMonthsToDate(value, months) {
  const [year, month, day] = value.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

function startEditing(product) {
  editingProductId = product.id;
  productQuantityInput.min = '0';
  productForm.elements.name.value = product.name;
  productForm.elements.sku.value = product.sku || '';
  productForm.elements.quantity.value = product.quantity;
  productForm.elements.unit.value = product.unit;
  productForm.elements.unit_price.value = product.unit_price || 0;
  productCurrencyControl.setCurrency(product.price_currency || 'CDF');
  productForm.elements.threshold.value = product.threshold;
  productForm.elements.batch.value = product.batch || '';
  productForm.elements.expiry.value = product.expiry || '';
  productForm.elements.expiry_alert_months.value = String(product.expiry_alert_months || 1);
  productFormTitle.textContent = 'Modifier un article';
  productSubmitLabel.textContent = 'Enregistrer les modifications';
  productSubmitIcon.textContent = '✓';
  syncProductEntryMode();
  cancelEditButton.hidden = false;
  showMessage(inventoryMessage, `Modification de « ${product.name} ».`);
  productForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  productForm.elements.name.focus({ preventScroll: true });
}

function cancelEdit() {
  editingProductId = null;
  productQuantityInput.min = '1';
  productForm.reset();
  productForm.elements.threshold.value = '5';
  productForm.elements.expiry_alert_months.value = '1';
  productForm.elements.unit_price.value = '0';
  productCurrencyControl.setCurrency('CDF');
  syncProductEntryMode();
  cancelEditButton.hidden = true;
}

function addCell(row, text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  row.append(cell);
}

function requestRemoval(removal) {
  if (!removal) return;
  const requiredPermission = removal.source === 'inventory'
    ? 'edit_stock'
    : removal.source === 'sale' ? 'delete_sale' : 'delete_invoice';
  if (!can(requiredPermission)) return;
  pendingRemoval = removal;
  const isInventoryItem = removal.source === 'inventory';
  deleteReasonTitle.textContent = isInventoryItem ? 'Confirmer la suppression' : 'Confirmer le retrait';
  deleteReasonSubmitButton.textContent = isInventoryItem ? 'Supprimer' : 'Retirer';
  deleteReasonItemName.textContent = `${isInventoryItem ? 'Article' : removal.source === 'sale' ? 'Vente' : 'Facture'} : ${removal.name}`;
  deleteReasonInput.value = '';
  showMessage(deleteReasonMessage, '');
  if (!deleteReasonDialog.open) deleteReasonDialog.showModal();
  deleteReasonInput.focus();
}

function createActionButton(label, action, id, accessibleName) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.action = action;
  button.dataset.id = id;
  button.setAttribute('aria-label', accessibleName);
  button.title = accessibleName;
  button.textContent = label;
  return button;
}

function normalizeCurrency(value) {
  return String(value || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CDF';
}

function createCurrencyFieldController({
  field,
  input,
  labelTextElement,
  baseLabel,
  badge,
  picker,
  onChange
}) {
  let currency = 'CDF';
  let suppressOpenOnFocus = false;
  const optionButtons = Array.from(picker.querySelectorAll('[data-currency-choice]'));

  function syncUi() {
    const isUsd = currency === 'USD';
    field.classList.toggle('is-usd', isUsd);
    labelTextElement.textContent = `${baseLabel} (${currency})`;
    badge.hidden = !isUsd;
    optionButtons.forEach((button) => {
      const choice = normalizeCurrency(button.dataset.currencyChoice);
      button.setAttribute('aria-pressed', String(choice === currency));
    });
  }

  function openPicker() {
    if (input.disabled) return;
    picker.hidden = false;
  }

  function closePicker() {
    picker.hidden = true;
  }

  function setCurrency(nextCurrency, notify = false) {
    currency = normalizeCurrency(nextCurrency);
    syncUi();
    if (notify && typeof onChange === 'function') onChange(currency);
  }

  input.addEventListener('focusin', () => {
    if (suppressOpenOnFocus) {
      suppressOpenOnFocus = false;
      return;
    }
    openPicker();
  });

  input.addEventListener('click', openPicker);

  field.addEventListener('focusout', (event) => {
    if (!field.contains(event.relatedTarget)) {
      closePicker();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!field.contains(event.target)) {
      closePicker();
    }
  });

  picker.addEventListener('pointerdown', (event) => {
    if (event.target.closest('[data-currency-choice]')) {
      event.preventDefault();
    }
  });

  picker.addEventListener('click', (event) => {
    const button = event.target.closest('[data-currency-choice]');
    if (!button) return;
    setCurrency(button.dataset.currencyChoice, true);
    closePicker();
    suppressOpenOnFocus = true;
    input.focus({ preventScroll: true });
    suppressOpenOnFocus = false;
  });

  syncUi();

  return {
    getCurrency: () => currency,
    setCurrency: (nextCurrency) => setCurrency(nextCurrency, false),
    closePicker
  };
}

function formatMoney(value, currency = 'CDF') {
  return `${Number(value || 0).toLocaleString('fr-CD', { maximumFractionDigits: 2 })} ${normalizeCurrency(currency)}`;
}

function formatCurrencyTotals(items, getAmount, getCurrency) {
  const totals = { CDF: 0, USD: 0 };
  const seen = new Set();
  for (const item of items) {
    const currency = normalizeCurrency(getCurrency(item));
    totals[currency] += Number(getAmount(item) || 0);
    seen.add(currency);
  }
  if (seen.size === 0) return formatMoney(0, 'CDF');
  return ['CDF', 'USD']
    .filter((currency) => seen.has(currency))
    .map((currency) => formatMoney(totals[currency], currency))
    .join(' · ');
}

function amountInFrench(value, currency = 'CDF') {
  const amount = Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 0 || amount >= 1000000000000) {
    throw new RangeError('Le montant ne peut pas être écrit en toutes lettres.');
  }
  const normalizedCurrency = normalizeCurrency(currency);
  const whole = Math.floor(amount);
  const cents = Math.round((amount - whole) * 100);
  const majorUnit = normalizedCurrency === 'USD'
    ? (whole === 1 ? 'dollar américain' : 'dollars américains')
    : (whole === 1 ? 'franc congolais' : 'francs congolais');
  const minorUnit = normalizedCurrency === 'USD'
    ? (cents === 1 ? 'cent' : 'cents')
    : (cents === 1 ? 'centime' : 'centimes');
  const centText = cents
    ? ` et ${integerInFrench(cents)} ${minorUnit}`
    : '';
  return `${integerInFrench(whole)} ${majorUnit}${centText}`;
}

function integerInFrench(value) {
  if (value < 1000) return hundredsInFrench(value);
  const scales = [
    { value: 1000000000, name: 'milliard' },
    { value: 1000000, name: 'million' },
    { value: 1000, name: 'mille' }
  ];
  let remainder = value;
  const parts = [];
  for (const scale of scales) {
    const count = Math.floor(remainder / scale.value);
    if (!count) continue;
    const countText = scale.value === 1000 && count === 1
      ? ''
      : `${hundredsInFrench(count)} `;
    parts.push(`${countText}${scale.name}${scale.name === 'mille' || count === 1 ? '' : 's'}`);
    remainder %= scale.value;
  }
  if (remainder) parts.push(hundredsInFrench(remainder));
  return parts.join(' ');
}

function hundredsInFrench(value) {
  if (value < 100) return tensInFrench(value);
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const prefix = hundreds === 1 ? 'cent' : `${tensInFrench(hundreds)} cent${remainder ? '' : 's'}`;
  return remainder ? `${prefix} ${tensInFrench(remainder)}` : prefix;
}

function tensInFrench(value) {
  const units = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  if (value <= 16) return units[value];
  if (value < 20) return `dix-${units[value - 10]}`;
  const tens = { 20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante' };
  if (value < 70) {
    const base = Math.floor(value / 10) * 10;
    const remainder = value % 10;
    if (!remainder) return tens[base];
    return remainder === 1 ? `${tens[base]} et un` : `${tens[base]}-${units[remainder]}`;
  }
  if (value === 71) return 'soixante et onze';
  if (value < 80) return `soixante-${tensInFrench(value - 60)}`;
  if (value === 80) return 'quatre-vingts';
  return `quatre-vingt-${tensInFrench(value - 80)}`;
}

async function loginFunctionErrorMessage(error) {
  const response = error?.context;
  if (response instanceof Response) {
    try {
      const body = await response.clone().json();
      if (body?.error) return body.error;
    } catch {}
    if (response.status === 404) return 'La fonction login-by-name est introuvable. Vérifiez son nom et son déploiement.';
    if (response.status === 401) return 'Prénom, nom, entreprise ou mot de passe incorrect, ou compte non confirmé dans Supabase Auth.';
    return `Erreur de connexion Supabase (${response.status}). Consultez les logs de login-by-name.`;
  }
  return error?.message || 'Impossible de joindre login-by-name. Vérifiez le réseau, le CORS et le port local.';
}

function friendlySaleError(error) {
  if (error.code === '22003') return 'La quantité demandée dépasse le stock disponible.';
  if (error.code === '42501') return 'Ce compte n’a pas le droit d’enregistrer une vente.';
  if (error.code === 'PGRST202' || error.code === '42883') return 'La fonction de vente Supabase n’est pas encore installée.';
  return friendlyError(error);
}

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle('is-error', isError);
}

function isAdminRole(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return normalized === 'admin' || normalized === 'superadmin';
}

function supabaseAuthStorageKey() {
  return `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
}

function authReturnKey() {
  return `${window.location.pathname}${window.location.search}`;
}

function hasExplicitAuth() {
  return sessionStorage.getItem('bs_authenticated') === '1'
    && sessionStorage.getItem('bs_auth_return_url') === authReturnKey();
}

function clearPersistedSession() {
  sessionStorage.removeItem('bs_authenticated');
  sessionStorage.removeItem('bs_auth_return_url');
  try {
    localStorage.removeItem(supabaseAuthStorageKey());
    sessionStorage.removeItem(supabaseAuthStorageKey());
  } catch {}
}

async function getValidSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session) {
    clearPersistedSession();
    return null;
  }
  return data.session;
}

let sessionRecoveryInProgress = false;
let refreshSessionPromise = null;
let sessionExpiredHandled = false;

function showExpiredSessionLogin() {
  if (sessionExpiredHandled) return;
  sessionExpiredHandled = true;
  if (supabase) supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  clearPersistedSession();
  showMessage(loginMessage, 'Votre session a expiré. Reconnectez-vous pour continuer.', true);
  showMessage(sessionRenewalMessage, 'Votre session a expiré. Reconnectez-vous pour continuer.', true);
  showLogin();
}

async function recoverSessionOnce() {
  if (!supabase) return false;
  if (!refreshSessionPromise) {
    refreshSessionPromise = (async () => {
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data?.session) return false;
      const { error: userError } = await supabase.auth.getUser();
      if (userError) return false;
      sessionStorage.setItem('bs_authenticated', '1');
      sessionExpiredHandled = false;
      return true;
    })().finally(() => { refreshSessionPromise = null; });
  }
  return refreshSessionPromise;
}

async function withSessionRetry(operation) {
  const first = await operation();
  if (!isAuthError(first?.error)) return first;
  if (sessionRecoveryInProgress) {
    const recovered = await refreshSessionPromise;
    if (!recovered) {
      showExpiredSessionLogin();
      return first;
    }
    return operation();
  }
  sessionRecoveryInProgress = true;
  try {
    const recovered = await recoverSessionOnce();
    if (!recovered) {
      showExpiredSessionLogin();
      return first;
    }
    const retry = await operation();
    if (isAuthError(retry?.error)) showExpiredSessionLogin();
    return retry;
  } finally {
    sessionRecoveryInProgress = false;
  }
}

async function safeRpc(fnName, args = {}, options = {}) {
  if (!supabase) return { data: null, error: new Error('Supabase non configuré.') };
  return withSessionRetry(() => supabase.rpc(fnName, args, options));
}

function normalizeRole(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'administrateur gestionnaire' || normalized === 'responsable' || normalized === 'manager') return 'manager';
  if (normalized === 'consultant' || normalized === 'consultation' || normalized === 'viewer') return 'viewer';
  if (isAdminRole(normalized)) return 'admin';
  return normalized;
}

function normalizeCompany(value) {
  const normalized = String(value || '').trim().toLowerCase();
  const aliases = {
    'bs print': 'print',
    'bs café': 'cafe',
    'bs cafe': 'cafe',
    'bs pharma': 'pharma',
    'bs tech': 'tech'
  };
  if (aliases[normalized]) return aliases[normalized];
  if (companies[normalized]) return normalized;
  const slug = companyKeyFromName(value);
  if (companies[slug]) return slug;
  const match = Object.entries(companies).find(([, entry]) =>
    String(entry.name || '').trim().toLowerCase() === normalized
  );
  return match?.[0] || normalized;
}

async function inviteUserErrorMessage(data, error) {
  if (data?.error) return data.error;
  if (error?.context instanceof Response) {
    const response = error.context;
    if (response.status === 404) return 'La fonction invite-user est introuvable. Vérifiez son nom et son déploiement.';
    if (response.status === 401) return 'Session invalide. Connectez-vous en tant qu’administrateur.';
    if (response.status === 403) return 'Accès refusé. Seul l’administrateur peut inviter un utilisateur.';
    try {
      const body = await response.clone().json();
      if (body?.error) return body.error;
    } catch {}
    if (response.status === 409) return 'Un compte existe déjà avec ce prénom et ce nom. Utilisez le compte existant ou vérifiez les informations.';
    return `Erreur Supabase (${response.status}). Vérifiez le déploiement et les logs de la fonction.`;
  }
  return error?.message || 'Impossible d’envoyer l’invitation. Vérifiez le déploiement de la fonction Supabase.';
}

function isSessionInvalidMessage(message) {
  return /session invalide|connexion requise|reconnectez/i.test(String(message || ''));
}

async function manageUsersErrorMessage(data, error) {
  if (data?.error) return data.error;
  if (error?.context instanceof Response) {
    const response = error.context;
    if (response.status === 404) return 'La fonction manage-users est introuvable. Déployez-la depuis supabase/functions/manage-users.';
    if (response.status === 401) return 'Session invalide. Reconnectez-vous en tant qu’administrateur.';
    if (response.status === 403) return 'Accès refusé. Seul l’administrateur peut gérer les utilisateurs.';
    try {
      const body = await response.clone().json();
      if (body?.error) return body.error;
    } catch {}
    return `Erreur Supabase (${response.status}). Vérifiez le déploiement et les logs de manage-users.`;
  }
  return error?.message || 'Impossible de gérer les utilisateurs. Vérifiez le déploiement de la fonction Supabase.';
}

function isAuthError(error) {
  return error?.code === 'PGRST301';
}

function isPermissionDenied(error) {
  return error?.code === '42501';
}

function isMissingDbObject(error, name) {
  const message = String(error?.message || '').toLowerCase();
  return error?.code === 'PGRST202' || error?.code === '42883' || message.includes(String(name).toLowerCase());
}

async function fallbackAddInventoryStock(existingProduct, quantity, error) {
  if (!isPermissionDenied(error) && !isMissingDbObject(error, 'add_inventory_stock')) return error;
  if (!can('edit_stock')) return error;
  const nextQuantity = Number(existingProduct.quantity || 0) + Number(quantity || 0);
  let query = supabase.from('inventory').update({ quantity: nextQuantity }).eq('id', existingProduct.id);
  if (!isAdminRole(profile?.role)) query = query.eq('company', companyKey);
  const { error: updateError } = await query;
  return updateError || null;
}

async function fallbackInsertInventory(productData, error) {
  if (!isPermissionDenied(error)) return error;
  if (!can('edit_stock')) return error;
  const payload = { ...productData, company: companyKey, sous_compagnie_id: await getMySousCompagnieId() };
  const { error: insertError } = await supabase.from('inventory').insert(payload);
  return insertError || null;
}

function friendlyError(error) {
  if (isAuthError(error)) {
    return 'Votre session a expiré. Reconnectez-vous pour continuer.';
  }
  if (isPermissionDenied(error)) {
    return "Accès refusé. Vérifiez le rôle du compte, les permissions et les règles de sécurité Supabase (migration SQL à jour).";
  }
  return error?.message || 'Une erreur est survenue. Réessayez.';
}

function inventoryTrashErrorMessage(error) {
  const message = error?.message || '';
  const normalizedMessage = message.toLocaleLowerCase('fr');
  const migrationMissing = ['deleted_at', 'get_inventory_trash', 'soft_delete_inventory_item', 'restore_inventory_item']
    .some((value) => normalizedMessage.includes(value));
  return migrationMissing
    ? `Mise à jour SQL requise. Exécutez supabase/inventory-trash.sql : ${message}`
    : friendlyError(error);
}

function salesManagementErrorMessage(error) {
  const message = error?.message || '';
  const normalizedMessage = message.toLocaleLowerCase('en');
  if (normalizedMessage.includes('column reference "company" is ambiguous')) {
    return `Correction SQL requise. Exécutez supabase/fix-invoice-management-company-ambiguity.sql : ${message}`;
  }
  const migrationMissing = error?.code === 'PGRST202'
    || [
      'get_all_trash',
      'get_invoice_management',
      'cancel_sale_line',
      'restore_cancelled_sale',
      'archive_sales_invoice',
      'restore_sales_invoice',
      'prepare_invoice_number_for_print',
      'voided_at',
      'invoice_archived_at'
    ].some((value) => message.includes(value));
  return migrationMissing
    ? `Mise à jour SQL requise. Exécutez supabase/sales-invoices-management.sql après les migrations précédentes : ${message}`
    : friendlyError(error);
}

function readInstallUnlock() {
  try {
    return Number(sessionStorage.getItem(INSTALL_UNLOCK_KEY) || '0') > Date.now();
  } catch {
    return false;
  }
}

function readInstallChoice() {
  try {
    const choice = sessionStorage.getItem(INSTALL_CHOICE_KEY);
    return INSTALL_MANIFESTS[choice] ? choice : null;
  } catch {
    return null;
  }
}

function injectInstallManifest(choice) {
  const href = INSTALL_MANIFESTS[choice];
  if (!href) return;
  let link = document.getElementById(INSTALL_MANIFEST_ID);
  if (!link) {
    link = document.createElement('link');
    link.id = INSTALL_MANIFEST_ID;
    link.rel = 'manifest';
    document.head.appendChild(link);
  }
  link.href = href;
}

function removeInstallManifest() {
  document.getElementById(INSTALL_MANIFEST_ID)?.remove();
}

function isInstallAdmin() {
  return !!profile && normalizeRole(profile.role) === 'admin';
}

function updateInstallButtons() {
  const isAdmin = isInstallAdmin();
  const unlocked = readInstallUnlock();
  const choice = readInstallChoice();
  if (installGroupButton) installGroupButton.hidden = !isAdmin;
  if (installTeamButton) installTeamButton.hidden = !isAdmin;
  if (installConfirmButton) installConfirmButton.hidden = !(isAdmin && unlocked && choice && installDeferredPrompt);
  if (!unlocked || !choice || (profile && !isAdmin)) removeInstallManifest();
}

function lockInstall() {
  try {
    sessionStorage.removeItem(INSTALL_CHOICE_KEY);
    sessionStorage.removeItem(INSTALL_UNLOCK_KEY);
  } catch {}
  pendingInstallChoice = null;
  installDeferredPrompt = null;
  removeInstallManifest();
  updateInstallButtons();
}

window.addEventListener('beforeinstallprompt', (event) => {
  const choice = readInstallChoice();
  if (!choice || !readInstallUnlock()) return;
  event.preventDefault();
  installDeferredPrompt = event;
  pendingInstallChoice = choice;
  updateInstallButtons();
});

window.addEventListener('appinstalled', () => {
  showMessage(installStatus, 'Application installée.');
  lockInstall();
});

function openInstallVerification(choice) {
  if (!isInstallAdmin() || !INSTALL_MANIFESTS[choice]) return;
  pendingInstallChoice = choice;
  installVerifyForm.reset();
  showMessage(installVerifyMessage, '');
  installVerifyButton.disabled = false;
  installVerifyDialog.showModal();
  installVerifyPasswordInput.focus();
}

installVerifyCancelButton?.addEventListener('click', () => {
  pendingInstallChoice = null;
  installVerifyDialog.close();
});

installGroupButton?.addEventListener('click', () => openInstallVerification('bs-group'));
installTeamButton?.addEventListener('click', () => openInstallVerification('bs-team'));

installVerifyForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!isInstallAdmin() || !pendingInstallChoice) return;
  const choice = pendingInstallChoice;
  const password = String(installVerifyPasswordInput.value || '');
  installVerifyButton.disabled = true;
  showMessage(installVerifyMessage, 'Vérification en cours.');
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const email = authData?.user?.email;
    if (authError || !email || authData.user.id !== activeUserId) {
      showMessage(installVerifyMessage, 'Impossible de valider l’installation.', true);
      return;
    }
    const verifyClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data: verified, error: verifyError } = await verifyClient.auth.signInWithPassword({ email, password });
    if (verifyError || !verified?.user || verified.user.id !== activeUserId) {
      showMessage(installVerifyMessage, 'Impossible de valider l’installation.', true);
      return;
    }
    try {
      sessionStorage.setItem(INSTALL_CHOICE_KEY, choice);
      sessionStorage.setItem(INSTALL_UNLOCK_KEY, String(Date.now() + INSTALL_UNLOCK_MS));
    } catch {}
    installVerifyDialog.close();
    installVerifyForm.reset();
    injectInstallManifest(choice);
    showMessage(installStatus, 'Installation autorisée pour 5 minutes.');
    window.location.reload();
  } catch {
    showMessage(installVerifyMessage, 'Impossible de valider l’installation.', true);
  } finally {
    installVerifyButton.disabled = false;
  }
});

installConfirmButton?.addEventListener('click', async () => {
  if (!isInstallAdmin() || !readInstallUnlock() || !readInstallChoice() || !installDeferredPrompt) {
    showMessage(installStatus, 'Utilisez le menu du navigateur > Installer l’application.', true);
    return;
  }
  const event = installDeferredPrompt;
  installDeferredPrompt = null;
  installConfirmButton.hidden = true;
  try {
    await event.prompt();
    const result = event.userChoice && typeof event.userChoice.then === 'function'
      ? await event.userChoice
      : null;
    lockInstall();
    showMessage(installStatus, result?.outcome === 'accepted'
      ? 'Application installée.'
      : 'Installation annulée.');
  } catch {
    lockInstall();
    showMessage(installStatus, 'Utilisez le menu du navigateur > Installer l’application.', true);
  }
});

// === Configuration: Gestion entreprise ===
(function () {
  const tabUsers = document.querySelector('#tab-users');
  const tabCompanies = document.querySelector('#tab-companies');
  const usersView = document.querySelector('#config-users-view');
  const companiesView = document.querySelector('#config-companies-view');
  const companyCards = document.querySelectorAll('.company-card');
  const detailView = document.querySelector('#company-detail-view');
  const detailTitle = document.querySelector('#company-detail-title');
  const companyUsersView = document.querySelector('#company-users-view');
  const companyUsersTitle = document.querySelector('#company-users-title');
  const companyUsersMessage = document.querySelector('#company-users-message');
  const companyUsersRows = document.querySelector('#company-users-rows');
  const companyUsersEmpty = document.querySelector('#company-users-empty');
  const companyUsersBackButton = document.querySelector('#company-users-back-button');
  const companyUsersCreateButton = document.querySelector('#company-users-create-button');
  const companyInviteRole = document.querySelector('#company-invite-role');
  const companyInviteSubmitButton = document.querySelector('#company-invite-submit-button');
  const companyInviteCancelButton = document.querySelector('#company-invite-cancel-button');
  const companyInviteMessage = document.querySelector('#company-invite-message');
  const companyInviteDialog = document.querySelector('#company-invite-dialog');
  const companyInviteTitle = document.querySelector('#company-invite-title');
  const subcompaniesList = document.querySelector('#subcompanies-list');
  const subcompanySearchInput = document.querySelector('#subcompany-search');
  const subcompaniesEmpty = document.querySelector('#subcompanies-empty');
  const loadMoreSubcompaniesButton = document.querySelector('#load-more-subcompanies');
  const addBtn = document.querySelector('#add-subcompany-button');
  const formView = document.querySelector('#subcompany-form-view');
  const form = document.querySelector('#subcompany-form');
  const cancelBtn = document.querySelector('#cancel-subcompany');
  const formTitle = document.querySelector('#subcompany-form-title');
  const motherSelect = form?.querySelector('[name="compagnie_mere"]');
  if (motherSelect && organisationKey !== 'all') {
    motherSelect.value = organisationName;
    Array.from(motherSelect.options).forEach((option) => {
      option.hidden = option.value !== organisationName;
    });
  }
  const SUBCOMPANY_PAGE_SIZE = 50;
  let currentMother = null;
  let currentSubcompany = null;
  let currentCompanyKey = '';
  let editingId = null;
  let editingSousCompagnieId = null;
  let subcompanyOffset = 0;
  let subcompanyTotal = 0;
  let subcompanySearchTimer;
  let subcompanyRequestId = 0;
  const subcompanyMessage = document.querySelector('#subcompany-message');
  const formMessage = document.querySelector('#subcompany-form-message');
  const logoInput = document.querySelector('#subcompany-logo-input');
  const logoPreview = document.querySelector('#subcompany-logo-preview');
  const logoRemove = document.querySelector('#subcompany-logo-remove');
  const logoPositionSelect = document.querySelector('#subcompany-logo-position');
  const detailOpenButton = document.querySelector('#subcompany-detail-open-button');
  const detailSummary = document.querySelector('#subcompany-detail-summary');
  const detailBackdrop = document.querySelector('#subcompany-detail-backdrop');
  const detailDrawer = document.querySelector('#subcompany-detail-drawer');
  const detailCloseButton = document.querySelector('#subcompany-detail-close');
  const detailCancelButton = document.querySelector('#subcompany-detail-cancel');
  const detailValidateButton = document.querySelector('#subcompany-detail-validate');
  const detailAddSectionButton = document.querySelector('#subcompany-detail-add-section');
  const detailSectionsList = document.querySelector('#subcompany-detail-sections-list');
  let draftLogo = { src: '', position: 'full' };
  let draftDetailSections = [];
  let panelDetailSections = [];

  const SECTION_IMAGE_EMPLACEMENTS = new Set(['apres_titre', 'apres_sous_titre', 'apres_paragraphe']);
  const SECTION_IMAGE_POSITIONS = new Set(['right', 'left', 'center', 'full']);
  const SECTION_IMAGE_DIMENSIONS = new Set([25, 40, 60, 80, 100]);
  const SECTION_POSITION_LABELS = {
    right: 'À droite',
    left: 'À gauche',
    center: 'Centrée',
    full: 'Pleine largeur'
  };

  function normalizeSectionImages(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((image) => image && typeof image.src === 'string' && image.src.startsWith('data:image/'))
      .slice(0, 3)
      .map((image) => {
        const dimension = Number(image.dimension);
        const normalized = {
          src: image.src,
          emplacement: SECTION_IMAGE_EMPLACEMENTS.has(image.emplacement) ? image.emplacement : 'apres_paragraphe',
          position: SECTION_IMAGE_POSITIONS.has(image.position) ? image.position : 'full'
        };
        if (SECTION_IMAGE_DIMENSIONS.has(dimension)) normalized.dimension = dimension;
        return normalized;
      });
  }

  function normalizeDetailSections(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => ({
        titre: String(item?.titre || '').trim(),
        sous_titre: String(item?.sous_titre || '').trim(),
        paragraphe: String(item?.paragraphe || '').trim(),
        images: normalizeSectionImages(item?.images)
      }))
      .filter((section) => section.titre || section.sous_titre || section.paragraphe || section.images.length);
  }

  function cloneDetailSections(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => ({
      titre: String(item?.titre || ''),
      sous_titre: String(item?.sous_titre || ''),
      paragraphe: String(item?.paragraphe || ''),
      images: normalizeSectionImages(item?.images).map((image) => ({ ...image }))
    }));
  }

  function makeEmptyDetailSections(count = 4) {
    return Array.from({ length: count }, () => ({ titre: '', sous_titre: '', paragraphe: '', images: [] }));
  }

  function updateDetailSummary() {
    if (!detailSummary) return;
    const sections = normalizeDetailSections(draftDetailSections);
    const count = sections.length;
    const imageCount = sections.reduce((total, section) => total + section.images.length, 0);
    const imagesLabel = imageCount ? `, ${imageCount} image${imageCount > 1 ? 's' : ''}` : '';
    if (count === 0) {
      detailSummary.textContent = 'Aucune section, cliquer pour ajouter';
    } else if (count === 1) {
      detailSummary.textContent = `1 section${imagesLabel}, cliquer pour modifier`;
    } else {
      detailSummary.textContent = `${count} sections${imagesLabel}, cliquer pour modifier`;
    }
  }

  function closeDetailDrawer() {
    if (detailBackdrop) detailBackdrop.hidden = true;
    if (detailDrawer) detailDrawer.hidden = true;
  }

  function renderPanelDetailSections() {
    if (!detailSectionsList) return;
    detailSectionsList.replaceChildren();
    panelDetailSections.forEach((section, index) => {
      const num = index + 1;
      const card = document.createElement('div');
      card.className = 'subcompany-detail-section-card';

      const head = document.createElement('div');
      head.className = 'subcompany-detail-section-head';
      const title = document.createElement('strong');
      title.textContent = `Section ${num}`;
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'quiet-button';
      removeButton.textContent = 'Supprimer';
      removeButton.addEventListener('click', () => {
        const hasContent = Boolean(
          String(section.titre || '').trim()
          || String(section.sous_titre || '').trim()
          || String(section.paragraphe || '').trim()
          || section.images?.length
        );
        if (hasContent && !window.confirm(`Supprimer la section ${num} et son contenu ?`)) return;
        panelDetailSections.splice(index, 1);
        renderPanelDetailSections();
      });
      head.append(title, removeButton);

      const titreLabel = document.createElement('label');
      titreLabel.textContent = `Titre ${num}`;
      const titreInput = document.createElement('input');
      titreInput.type = 'text';
      titreInput.lang = 'fr';
      titreInput.setAttribute('spellcheck', 'true');
      titreInput.setAttribute('autocorrect', 'on');
      titreInput.setAttribute('autocapitalize', 'sentences');
      titreInput.placeholder = `Titre de la section ${num}`;
      titreInput.value = section.titre || '';
      titreInput.addEventListener('input', () => { section.titre = titreInput.value; });
      titreLabel.append(titreInput);

      const sousTitreLabel = document.createElement('label');
      sousTitreLabel.textContent = `Sous-titre ${num}`;
      const sousTitreInput = document.createElement('input');
      sousTitreInput.type = 'text';
      sousTitreInput.lang = 'fr';
      sousTitreInput.setAttribute('spellcheck', 'true');
      sousTitreInput.setAttribute('autocorrect', 'on');
      sousTitreInput.setAttribute('autocapitalize', 'sentences');
      sousTitreInput.placeholder = `Sous-titre de la section ${num}`;
      sousTitreInput.value = section.sous_titre || '';
      sousTitreInput.addEventListener('input', () => { section.sous_titre = sousTitreInput.value; });
      sousTitreLabel.append(sousTitreInput);

      const paraLabel = document.createElement('label');
      paraLabel.textContent = `Paragraphe ${num}`;
      const paraInput = document.createElement('textarea');
      paraInput.rows = 3;
      paraInput.lang = 'fr';
      paraInput.setAttribute('spellcheck', 'true');
      paraInput.setAttribute('autocorrect', 'on');
      paraInput.setAttribute('autocapitalize', 'sentences');
      paraInput.placeholder = `Texte de la section ${num}`;
      paraInput.value = section.paragraphe || '';
      paraInput.addEventListener('input', () => { section.paragraphe = paraInput.value; });
      paraLabel.append(paraInput);

      const mediaBlock = document.createElement('div');
      mediaBlock.className = 'subcompany-detail-media';
      const mediaHead = document.createElement('div');
      mediaHead.className = 'subcompany-detail-media-head';
      const mediaLabel = document.createElement('strong');
      mediaLabel.textContent = `Images de la section ${num} (${(section.images || []).length}/3)`;
      const mediaHint = document.createElement('span');
      mediaHint.textContent = 'Choisissez où et comment chaque image s’affiche.';
      mediaHead.append(mediaLabel, mediaHint);
      mediaBlock.append(mediaHead);

      (section.images || []).forEach((image, imageIndex) => {
        const item = document.createElement('div');
        item.className = 'subcompany-detail-image-item';

        const previewWrap = document.createElement('div');
        previewWrap.className = 'subcompany-detail-image-preview-wrap';
        const previewCaption = document.createElement('span');
        previewCaption.className = 'subcompany-detail-image-preview-caption';
        const previewStage = document.createElement('div');
        previewStage.className = 'subcompany-detail-image-preview-stage';
        const preview = document.createElement('img');
        preview.src = image.src;
        preview.alt = '';
        previewStage.append(preview);
        previewWrap.append(previewCaption, previewStage);

        const updatePreview = () => {
          const pos = SECTION_IMAGE_POSITIONS.has(image.position) ? image.position : 'full';
          const dim = SECTION_IMAGE_DIMENSIONS.has(Number(image.dimension)) ? Number(image.dimension) : null;
          previewStage.dataset.position = pos;
          if (dim) {
            preview.style.width = `${dim}%`;
            preview.style.maxWidth = '100%';
            previewCaption.textContent = `Aperçu : ${dim} % · ${SECTION_POSITION_LABELS[pos]}`;
          } else if (pos === 'left' || pos === 'right') {
            preview.style.width = '45%';
            preview.style.maxWidth = '100%';
            previewCaption.textContent = `Aperçu : par défaut (45 %) · ${SECTION_POSITION_LABELS[pos]}`;
          } else if (pos === 'center') {
            preview.style.width = 'auto';
            preview.style.maxWidth = '100%';
            previewCaption.textContent = `Aperçu : taille naturelle · ${SECTION_POSITION_LABELS[pos]}`;
          } else {
            preview.style.width = '100%';
            preview.style.maxWidth = '100%';
            previewCaption.textContent = `Aperçu : par défaut (100 %) · ${SECTION_POSITION_LABELS[pos]}`;
          }
        };

        const controls = document.createElement('div');
        controls.className = 'subcompany-detail-image-controls';

        const emplacementSelect = document.createElement('select');
        emplacementSelect.setAttribute('aria-label', `Emplacement de l’image ${imageIndex + 1} de la section ${num}`);
        emplacementSelect.append(
          new Option('Après le titre', 'apres_titre'),
          new Option('Après le sous-titre', 'apres_sous_titre'),
          new Option('Après le paragraphe', 'apres_paragraphe')
        );
        emplacementSelect.value = image.emplacement || 'apres_paragraphe';
        emplacementSelect.addEventListener('change', () => { image.emplacement = emplacementSelect.value; });

        const dimensionSelect = document.createElement('select');
        dimensionSelect.setAttribute('aria-label', `Dimension de l’image ${imageIndex + 1} de la section ${num}`);
        dimensionSelect.append(
          new Option('Dimension : par défaut (actuel)', ''),
          new Option('Très petite (25 %)', '25'),
          new Option('Petite (40 %)', '40'),
          new Option('Moyenne (60 %)', '60'),
          new Option('Grande (80 %)', '80'),
          new Option('Pleine largeur (100 %)', '100')
        );
        dimensionSelect.value = SECTION_IMAGE_DIMENSIONS.has(Number(image.dimension)) ? String(Number(image.dimension)) : '';
        dimensionSelect.addEventListener('change', () => {
          const dim = Number(dimensionSelect.value);
          if (SECTION_IMAGE_DIMENSIONS.has(dim)) {
            image.dimension = dim;
          } else {
            delete image.dimension;
          }
          updatePreview();
        });

        const positionSelect = document.createElement('select');
        positionSelect.setAttribute('aria-label', `Position de l’image ${imageIndex + 1} de la section ${num}`);
        positionSelect.append(
          new Option('Image à droite, texte à gauche', 'right'),
          new Option('Image à gauche, texte à droite', 'left'),
          new Option('Image au centre', 'center'),
          new Option('Image en pleine largeur', 'full')
        );
        positionSelect.value = image.position || 'full';
        positionSelect.addEventListener('change', () => {
          image.position = positionSelect.value;
          if (image.position === 'full') {
            image.dimension = 100;
            dimensionSelect.value = '100';
          }
          updatePreview();
        });

        const actions = document.createElement('div');
        actions.className = 'subcompany-detail-image-actions';
        const replaceInput = document.createElement('input');
        replaceInput.type = 'file';
        replaceInput.accept = 'image/*';
        replaceInput.hidden = true;
        replaceInput.addEventListener('change', async () => {
          const file = replaceInput.files?.[0];
          replaceInput.value = '';
          if (!file) return;
          try {
            image.src = await compressImageToDataUrl(file, 900, 0.78);
            renderPanelDetailSections();
            showMessage(formMessage, 'Image remplacée.');
          } catch (error) {
            showMessage(formMessage, error.message || 'Impossible de traiter l’image.', true);
          }
        });
        const replaceButton = document.createElement('button');
        replaceButton.type = 'button';
        replaceButton.className = 'quiet-button';
        replaceButton.textContent = 'Remplacer';
        replaceButton.addEventListener('click', () => replaceInput.click());
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'quiet-button';
        removeButton.textContent = 'Retirer';
        removeButton.addEventListener('click', () => {
          section.images.splice(imageIndex, 1);
          renderPanelDetailSections();
        });
        actions.append(replaceButton, removeButton, replaceInput);
        controls.append(emplacementSelect, positionSelect, dimensionSelect, actions);
        item.append(previewWrap, controls);
        updatePreview();
        mediaBlock.append(item);
      });

      const addInput = document.createElement('input');
      addInput.type = 'file';
      addInput.accept = 'image/*';
      addInput.hidden = true;
      addInput.addEventListener('change', async () => {
        const file = addInput.files?.[0];
        addInput.value = '';
        if (!file) return;
        try {
          const src = await compressImageToDataUrl(file, 900, 0.78);
          if (!Array.isArray(section.images)) section.images = [];
          if (section.images.length >= 3) throw new Error('Maximum 3 images par section.');
          section.images.push({ src, emplacement: 'apres_paragraphe', position: 'full', dimension: 100 });
          renderPanelDetailSections();
          showMessage(formMessage, 'Image ajoutée à la section.');
        } catch (error) {
          showMessage(formMessage, error.message || 'Impossible de traiter l’image.', true);
        }
      });
      const addButton = document.createElement('button');
      addButton.type = 'button';
      addButton.className = 'quiet-button subcompany-detail-add-image';
      addButton.textContent = '+ Ajouter une image à cette section';
      addButton.disabled = (section.images || []).length >= 3;
      addButton.addEventListener('click', () => addInput.click());
      mediaBlock.append(addButton, addInput);

      card.append(head, titreLabel, sousTitreLabel, paraLabel, mediaBlock);
      detailSectionsList.append(card);
    });
  }

  function openDetailDrawer() {
    const existing = normalizeDetailSections(draftDetailSections);
    panelDetailSections = existing.length ? cloneDetailSections(existing) : makeEmptyDetailSections(4);
    renderPanelDetailSections();
    if (detailBackdrop) detailBackdrop.hidden = false;
    if (detailDrawer) detailDrawer.hidden = false;
    const firstInput = detailSectionsList?.querySelector('input');
    firstInput?.focus();
  }

  detailOpenButton?.addEventListener('click', openDetailDrawer);
  detailBackdrop?.addEventListener('click', closeDetailDrawer);
  detailCloseButton?.addEventListener('click', closeDetailDrawer);
  detailCancelButton?.addEventListener('click', closeDetailDrawer);
  detailValidateButton?.addEventListener('click', () => {
    draftDetailSections = normalizeDetailSections(panelDetailSections);
    updateDetailSummary();
    closeDetailDrawer();
  });
  detailAddSectionButton?.addEventListener('click', () => {
    panelDetailSections.push({ titre: '', sous_titre: '', paragraphe: '', images: [] });
    renderPanelDetailSections();
    const inputs = detailSectionsList?.querySelectorAll('.subcompany-detail-section-card input[type="text"]');
    if (inputs?.length) inputs[inputs.length - 2]?.focus();
  });
  userAdminDialog?.addEventListener('cancel', (event) => {
    if (detailDrawer && !detailDrawer.hidden) {
      event.preventDefault();
      closeDetailDrawer();
    }
  });

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
      reader.readAsDataURL(file);
    });
  }

  async function compressLogoToDataUrl(file, maxDimension = 1600, maxBytes = 1200000) {
    if (!file || !file.type.startsWith('image/')) throw new Error('Format d’image non pris en charge.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Logo trop volumineux (maximum 10 Mo).');
    let source;
    let objectUrl;
    try {
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        source = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Logo illisible.'));
          img.src = objectUrl;
        });
      }
      const width = source.width || source.naturalWidth;
      const height = source.height || source.naturalHeight;
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const passthroughTypes = new Set(['image/png', 'image/webp', 'image/gif', 'image/jpeg']);
      if (scale === 1 && passthroughTypes.has(file.type)) {
        const originalDataUrl = await readFileAsDataUrl(file);
        if (originalDataUrl.startsWith('data:image/') && originalDataUrl.length <= maxBytes) {
          return {
            src: originalDataUrl,
            width,
            height,
            format: file.type.replace('image/', '').toUpperCase()
          };
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
      const pngDataUrl = canvas.toDataURL('image/png');
      if (pngDataUrl.startsWith('data:image/png') && pngDataUrl.length <= maxBytes) {
        return { src: pngDataUrl, width: targetWidth, height: targetHeight, format: 'PNG' };
      }
      const webpDataUrl = canvas.toDataURL('image/webp', 0.98);
      if (webpDataUrl.startsWith('data:image/webp') && webpDataUrl.length <= maxBytes) {
        return { src: webpDataUrl, width: targetWidth, height: targetHeight, format: 'WEBP' };
      }
      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
      if (jpegDataUrl.length <= maxBytes) {
        return { src: jpegDataUrl, width: targetWidth, height: targetHeight, format: 'JPEG' };
      }
      throw new Error('Logo trop lourd même après redimensionnement (max ~900 Ko).');
    } finally {
      source?.close?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  async function compressImageToDataUrl(file, maxDimension = 720, quality = 0.78, maxBytes = 220000) {
    if (!file || !file.type.startsWith('image/')) throw new Error('Format d’image non pris en charge.');
    if (file.size > 8 * 1024 * 1024) throw new Error('Image trop volumineuse (maximum 8 Mo).');
    let source;
    let objectUrl;
    try {
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        source = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Image illisible.'));
          img.src = objectUrl;
        });
      }
      const width = source.width || source.naturalWidth;
      const height = source.height || source.naturalHeight;
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
      let dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > maxBytes) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      if (dataUrl.length > maxBytes) throw new Error('Image trop lourde après compression.');
      return dataUrl;
    } finally {
      source?.close?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  function renderDraftLogo() {
    if (!logoPreview) return;
    const img = logoPreview.querySelector('img');
    if (!draftLogo.src) {
      logoPreview.hidden = true;
      img.removeAttribute('src');
      if (logoPositionSelect) logoPositionSelect.disabled = true;
      return;
    }
    logoPreview.hidden = false;
    img.src = draftLogo.src;
    if (logoPositionSelect) {
      logoPositionSelect.disabled = false;
      logoPositionSelect.value = LOGO_POSITIONS.has(draftLogo.position) ? draftLogo.position : 'full';
    }
  }
  renderDraftLogo();

  function showTab(name) {
    if (name === 'users') {
      tabUsers?.classList.add('active'); tabCompanies?.classList.remove('active');
      if (usersView) usersView.hidden = false;
      if (companiesView) companiesView.hidden = true;
      refreshManagedUsers();
    } else {
      tabCompanies?.classList.add('active'); tabUsers?.classList.remove('active');
      if (usersView) usersView.hidden = true;
      if (companiesView) companiesView.hidden = false;
      if (formView) formView.hidden = true;
      if (companyUsersView) companyUsersView.hidden = true;
      if (detailView) detailView.hidden = true;
      loadCounts();
    }
  }
  tabUsers?.addEventListener('click', () => showTab('users'));
  tabCompanies?.addEventListener('click', () => showTab('companies'));

  async function loadCounts() {
    if (!window.supabase) return;
    const mothers = ['BS GROUP', 'BS TEAM'];
    for (const m of mothers) {
      const { count } = await window.supabase.from('companies').select('company_key', { count: 'exact', head: true }).eq('compagnie_mere', m).eq('actif', true);
      const el = document.querySelector(m === 'BS GROUP' ? '#count-bs-group' : '#count-bs-team');
      if (el) el.textContent = `${count || 0} entreprises`;
    }
  }

  loadMoreSubcompaniesButton?.addEventListener('click', () => {
    if (currentMother) loadSubcompanies(currentMother, { append: true });
  });
  subcompanySearchInput?.addEventListener('input', () => {
    clearTimeout(subcompanySearchTimer);
    subcompanySearchTimer = setTimeout(() => {
      if (currentMother) loadSubcompanies(currentMother);
    }, 250);
  });

  async function loadSubcompanies(mother, options = {}) {
    const requestId = ++subcompanyRequestId;
    const appendRows = Boolean(options.append) && mother === currentMother;
    if (!appendRows) {
      currentMother = mother;
      currentSubcompany = null;
      subcompanyOffset = 0;
      subcompanyTotal = 0;
      if (detailTitle) detailTitle.textContent = mother;
      if (detailView) detailView.hidden = false;
      if (companyUsersView) companyUsersView.hidden = true;
      if (formView) formView.hidden = true;
      if (subcompaniesList) subcompaniesList.replaceChildren();
      if (subcompaniesEmpty) {
        subcompaniesEmpty.textContent = 'Aucune entreprise trouvée.';
        subcompaniesEmpty.hidden = true;
      }
      if (loadMoreSubcompaniesButton) loadMoreSubcompaniesButton.hidden = true;
    }
    if (!subcompaniesList) return;
    if (loadMoreSubcompaniesButton) loadMoreSubcompaniesButton.disabled = true;
    const term = (subcompanySearchInput?.value || '').trim();
    let query = window.supabase
      .from('companies')
      .select('company_key, nom, compagnie_mere, categorie, actif, sous_compagnie_id, sous_compagnies (visible_publiquement)', { count: 'exact' })
      .eq('compagnie_mere', mother)
      .order('nom')
      .range(subcompanyOffset, subcompanyOffset + SUBCOMPANY_PAGE_SIZE - 1);
    if (term) query = query.ilike('nom', `%${term}%`);
    const { data, error, count } = await query;
    if (requestId !== subcompanyRequestId) return;
    if (loadMoreSubcompaniesButton) loadMoreSubcompaniesButton.disabled = false;
    if (error) {
      if (subcompaniesEmpty) {
        subcompaniesEmpty.textContent = error.message || 'Impossible de charger les entreprises.';
        subcompaniesEmpty.hidden = false;
      }
      return;
    }
    const rows = data || [];
    for (const companyRow of rows) {
      const row = document.createElement('div');
      row.className = 'subcompany-row';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      const name = document.createElement('strong');
      name.textContent = companyRow.nom;
      const actions = document.createElement('div');
      actions.className = 'subcompany-actions';
      const makeButton = (action, label) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet-button';
        button.dataset.action = action;
        button.dataset.companyKey = companyRow.company_key;
        button.dataset.sousCompagnieId = companyRow.sous_compagnie_id || '';
        button.textContent = label;
        return button;
      };
      const active = companyRow.actif !== false;
      const statusButton = makeButton('status', active ? 'Désactiver' : 'Activer');
      statusButton.dataset.active = String(active);
      const isPublic = companyRow.sous_compagnies ? companyRow.sous_compagnies.visible_publiquement === true : false;
      const publicButton = makeButton('public', 'Public');
      publicButton.className = 'quiet-button subcompany-public-button';
      publicButton.dataset.visible = String(isPublic);
      publicButton.setAttribute('aria-pressed', String(isPublic));
      publicButton.title = isPublic ? 'Visible publiquement : cliquer pour masquer' : 'Masquée du public : cliquer pour rendre publique';
      const editButton = makeButton('edit', 'Modifier');
      const deleteButton = makeButton('delete', 'Supprimer');
      actions.append(publicButton, statusButton, editButton, deleteButton);
      row.append(name, actions);

      const openRow = () => openCompanyUsers({
        id: companyRow.sous_compagnie_id || companyRow.company_key,
        nom: companyRow.nom,
        company_key: companyRow.company_key,
        sous_compagnie_id: companyRow.sous_compagnie_id || null
      });
      actions.addEventListener('click', (event) => event.stopPropagation());
      actions.addEventListener('keydown', (event) => event.stopPropagation());
      row.addEventListener('click', openRow);
      row.addEventListener('keydown', (event) => {
        if (event.target !== row) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openRow();
        }
      });

      publicButton.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (!companyRow.sous_compagnie_id) {
          showMessage(subcompanyMessage, `« ${companyRow.nom} » n’a pas de fiche entreprise associée.`, true);
          return;
        }
        const nextVisible = publicButton.dataset.visible !== 'true';
        publicButton.disabled = true;
        const { error } = await window.supabase
          .from('sous_compagnies')
          .update({ visible_publiquement: nextVisible })
          .eq('id', companyRow.sous_compagnie_id);
        publicButton.disabled = false;
        if (error) {
          showMessage(subcompanyMessage, `Impossible de modifier la visibilité de « ${companyRow.nom} » : ${error.message}`, true);
          return;
        }
        showMessage(subcompanyMessage, `« ${companyRow.nom} » est maintenant ${nextVisible ? 'publique' : 'masquée du public'}.`);
        await loadCompanyDirectory(true);
        await loadSubcompanies(currentMother);
      });

      statusButton.addEventListener('click', async (event) => {
        event.stopPropagation();
        const nextActive = statusButton.dataset.active !== 'true';
        statusButton.disabled = true;
        const { data: updated, error } = await window.supabase
          .from('companies')
          .update({ actif: nextActive })
          .eq('company_key', companyRow.company_key)
          .select('company_key');
        statusButton.disabled = false;
        if (error) {
          window.alert(`Impossible de ${nextActive ? 'activer' : 'désactiver'} « ${companyRow.nom} » : ${error.message}`);
          return;
        }
        if (!updated?.length) {
          window.alert(`Statut de « ${companyRow.nom} » non mis à jour.`);
          return;
        }
        await loadCompanyDirectory(true);
        await loadSubcompanies(currentMother);
        loadCounts();
      });

      editButton.addEventListener('click', async (event) => {
        event.stopPropagation();
        const { data: company, error: companyError } = await window.supabase.from('companies').select('company_key, nom, compagnie_mere, categorie, sous_compagnie_id, invoice_description').eq('company_key', companyRow.company_key).maybeSingle();
        if (companyError) {
          showMessage(subcompanyMessage, `Impossible de charger « ${companyRow.nom} » : ${companyError.message}`, true);
          return;
        }
        if (!company) {
          showMessage(subcompanyMessage, `« ${companyRow.nom} » est introuvable.`, true);
          return;
        }
        let location = null;
        if (company.sous_compagnie_id) {
          const { data: sousCompagnie, error: locationError } = await window.supabase.from('sous_compagnies').select('*').eq('id', company.sous_compagnie_id).maybeSingle();
          if (locationError) {
            showMessage(subcompanyMessage, `Impossible de charger la fiche publique de « ${companyRow.nom} » : ${locationError.message}`, true);
            return;
          }
          location = sousCompagnie;
        }
        const values = { ...company, ...(location || {}) };
        editingId = company.company_key;
        editingSousCompagnieId = company.sous_compagnie_id || null;
        if (motherSelect) motherSelect.value = values.compagnie_mere || 'BS GROUP';
        if (form) {
          form.nom.value = values.nom || '';
          form.invoice_description.value = values.invoice_description || '';
          form.pays.value = values.pays || '';
          form.province.value = values.province || '';
          form.ville.value = values.ville || '';
          form.commune.value = values.commune || '';
          form.quartier.value = values.quartier || '';
          form.avenue.value = values.avenue || '';
          form.public_phone.value = values.public_phone || '';
          form.categorie.value = values.categorie || 'Éducation';
          form.sous_categorie.value = values.sous_categorie || '';
          form.visible_publiquement.checked = values.visible_publiquement === true;
          draftLogo = parseStoredLogo(values.logo);
          draftDetailSections = normalizeDetailSections(values.detail_sections);
          renderDraftLogo();
          updateDetailSummary();
          closeDetailDrawer();
        }
        showMessage(formMessage, '');
        if (formTitle) formTitle.textContent = 'Modifier la sous-compagnie';
        if (formView) formView.hidden = false;
      });

      deleteButton.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (!window.confirm(`Supprimer définitivement « ${companyRow.nom} » ?`)) return;
        deleteButton.disabled = true;
        let { error } = await window.supabase.from('companies').delete().eq('company_key', companyRow.company_key);
        if (!error && companyRow.sous_compagnie_id) {
          ({ error } = await window.supabase.from('sous_compagnies').delete().eq('id', companyRow.sous_compagnie_id));
        }
        deleteButton.disabled = false;
        if (error) {
          window.alert(`Impossible de supprimer « ${companyRow.nom} » : ${error.message}`);
          return;
        }
        delete companies[companyRow.company_key];
        await loadCompanyDirectory(true);
        await loadSubcompanies(currentMother);
        loadCounts();
      });

      subcompaniesList.append(row);
    }
    subcompanyOffset += rows.length;
    subcompanyTotal = count ?? subcompanyOffset;
    if (subcompaniesEmpty) subcompaniesEmpty.hidden = subcompanyOffset > 0;
    if (loadMoreSubcompaniesButton) loadMoreSubcompaniesButton.hidden = subcompanyOffset >= subcompanyTotal;
  }


  async function resolveCompanyKeyForSubcompany(subcompany) {
    if (!subcompany) return '';
    if (subcompany.company_key) return subcompany.company_key;
    const key = Object.entries(companies).find(([, value]) => value.sousCompagnieId === subcompany.id)?.[0];
    if (key) return key;
    const { data } = await window.supabase.from('companies').select('company_key').eq('sous_compagnie_id', subcompany.id).limit(1);
    return data?.[0]?.company_key || companyKeyFromName(subcompany.nom);
  }

  function renderCompanyUsers() {
    if (!companyUsersRows) return;
    companyUsersRows.replaceChildren();
    const search = (managedUsers || []).filter((user) =>
      currentSubcompany && (user.sous_compagnie_id === currentSubcompany.id
        || (user.company && user.company === currentCompanyKey))
    ).sort((a, b) => {
      const last = (a.last_name || '').localeCompare(b.last_name || '', 'fr');
      return last || (a.first_name || '').localeCompare(b.first_name || '', 'fr');
    });
    companyUsersEmpty.hidden = search.length > 0;
    for (const user of search) {
      const row = document.createElement('tr');
      const nameCell = document.createElement('td');
      const name = document.createElement('span');
      name.className = 'managed-user-name';
      name.textContent = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Nom non renseigné';
      const email = document.createElement('span');
      email.className = 'managed-user-email';
      email.textContent = user.email;
      nameCell.append(name, email);
      const roleCell = document.createElement('td');
      roleCell.textContent = roleLabels[normalizeRole(user.role)] || user.role;
      const statusCell = document.createElement('td');
      const status = document.createElement('span');
      status.className = `managed-user-status${user.active ? '' : ' is-inactive'}`;
      status.textContent = user.active ? 'Actif' : 'Désactivé';
      statusCell.append(status);
      const actionsCell = document.createElement('td');
      actionsCell.append(
        createManagedUserButton('Modifier', 'edit', user.id),
        createManagedUserButton('Supprimer', 'status', user.id)
      );
      row.append(nameCell, roleCell, statusCell, actionsCell);
      companyUsersRows.append(row);
    }
  }

  async function openCompanyUsers(subcompany) {
    currentSubcompany = subcompany;
    currentCompanyKey = await resolveCompanyKeyForSubcompany(subcompany);
    if (detailView) detailView.hidden = true;
    if (companyUsersView) companyUsersView.hidden = false;
    if (companyUsersTitle) companyUsersTitle.textContent = subcompany.nom;
    if (companyInviteDialog?.open) companyInviteDialog.close();
    if (companyUsersMessage) showMessage(companyUsersMessage, 'Chargement des utilisateurs…');
    await refreshManagedUsers();
    showMessage(companyUsersMessage, '');
    renderCompanyUsers();
  }

  companyUsersBackButton?.addEventListener('click', () => {
    if (companyUsersView) companyUsersView.hidden = true;
    if (detailView) detailView.hidden = false;
  });

  function openCompanyInviteForm() {
    if (!companyInviteForm || !companyInviteDialog) return;
    if (!currentCompanyKey) {
      showMessage(companyUsersMessage, 'Ouvrez d’abord une entreprise.', true);
      return;
    }
    companyInviteForm.reset();
    setPermissionValues(companyInviteForm, {}, normalizeRole(companyInviteRole?.value || 'manager'));
    if (companyInviteTitle) companyInviteTitle.textContent = `Créer un utilisateur · ${currentSubcompany?.nom || ''}`;
    showMessage(companyInviteMessage, '');
    if (!companyInviteDialog.open) companyInviteDialog.showModal();
    companyInviteForm.querySelector('[name="email"]')?.focus();
  }

  document.addEventListener('click', (event) => {
    if (!event.target.closest('#company-users-create-button')) return;
    event.preventDefault();
    openCompanyInviteForm();
  });

  companyInviteCancelButton?.addEventListener('click', () => companyInviteDialog?.close());
  companyInviteDialog?.addEventListener('close', () => showMessage(companyInviteMessage, ''));
  companyInviteDialog?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.stopPropagation();
  });

  companyInviteRole?.addEventListener('change', () => {
    setPermissionValues(companyInviteForm, {}, normalizeRole(companyInviteRole.value));
  });

  companyInviteForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!companyInviteForm || !currentCompanyKey) return;
    const formData = new FormData(companyInviteForm);
    const email = String(formData.get('email')).trim();
    const role = normalizeRole(String(formData.get('role')));
    companyInviteSubmitButton.disabled = true;
    showMessage(companyInviteMessage, 'Envoi de l’invitation…');
    const { data, error } = await window.supabase.functions.invoke('invite-user', {
      body: {
        email,
        first_name: String(formData.get('first_name')).trim(),
        last_name: String(formData.get('last_name')).trim(),
        company: currentCompanyKey,
        role,
        permissions: readPermissionValues(companyInviteForm)
      }
    });
    companyInviteSubmitButton.disabled = false;
    if (error || data?.error) {
      showMessage(companyInviteMessage, data?.error || await inviteUserErrorMessage(data, error), true);
      return;
    }
    companyInviteForm.reset();
    setPermissionValues(companyInviteForm, {}, normalizeRole(companyInviteRole?.value || 'manager'));
    companyInviteDialog?.close();
    await refreshManagedUsers();
    renderCompanyUsers();
    showMessage(companyUsersMessage, `Invitation envoyée à ${email}.`);
  });

  companyUsersRows?.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-user-action]');
    if (!button) return;
    const user = (managedUsers || []).find((item) => item.id === button.dataset.userId);
    if (!user) return;
    if (button.dataset.userAction === 'status') {
      const active = !user.active;
      const confirmation = active
        ? `Réactiver le compte de ${user.first_name} ${user.last_name} ?`
        : `Supprimer le compte de ${user.first_name} ${user.last_name} ?`;
      if (!window.confirm(confirmation)) return;
      button.disabled = true;
      showMessage(companyUsersMessage, active ? 'Réactivation du compte…' : 'Suppression du compte…');
      const { data, error } = await window.supabase.functions.invoke('manage-users', {
        body: { action: 'status', user_id: user.id, active }
      });
      button.disabled = false;
      if (error || data?.error) {
        showMessage(companyUsersMessage, data?.error || await manageUsersErrorMessage(data, error), true);
        return;
      }
      showMessage(companyUsersMessage, active ? 'Compte réactivé.' : 'Compte supprimé.');
      await refreshManagedUsers();
      renderCompanyUsers();
      return;
    }
    if (button.dataset.userAction !== 'edit') return;
    selectedManagedUser = user;
    userEditForm.querySelector('[name="email"]').value = user.email;
    userEditForm.querySelector('[name="first_name"]').value = user.first_name;
    userEditForm.querySelector('[name="last_name"]').value = user.last_name;
    editUserRole.value = user.role;
    await hydrateCompanies([user.company]);
    populateCompanySelect(editUserCompany, {
      blankLabel: 'Sélectionnez l’emplacement',
      selected: user.company || '',
      filter: companyDirectoryFilter
    });
    editUserCompany.value = companies[user.company] ? user.company : '';
    setPermissionValues(userEditForm, user.permissions || {}, user.role);
    syncManagedUserLocationField();
    if (companyUsersView) companyUsersView.hidden = true;
    if (usersView) usersView.hidden = false;
    if (companiesView) companiesView.hidden = true;
    managedUsersListPanel.hidden = true;
    userPasswordPanel.hidden = true;
    userEditPanel.hidden = false;
  });

  companyCards.forEach((card) => {
    card.addEventListener('click', () => {
      if (subcompanySearchInput) subcompanySearchInput.value = '';
      loadSubcompanies(card.dataset.company);
    });
  });

  addBtn?.addEventListener('click', () => {
    editingId = null;
    editingSousCompagnieId = null;
    if (form) form.reset();
    draftLogo = { src: '', position: 'full' };
    draftDetailSections = [];
    renderDraftLogo();
    updateDetailSummary();
    closeDetailDrawer();
    showMessage(formMessage, '');
    if (motherSelect) motherSelect.value = currentMother || 'BS GROUP';
    if (formTitle) formTitle.textContent = 'Ajouter une entreprise';
    if (formView) formView.hidden = false;
  });
  cancelBtn?.addEventListener('click', () => {
    closeDetailDrawer();
    if (formView) formView.hidden = true;
  });

  logoPositionSelect?.addEventListener('change', () => {
    draftLogo.position = LOGO_POSITIONS.has(logoPositionSelect.value) ? logoPositionSelect.value : 'full';
  });
  logoInput?.addEventListener('change', async () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    try {
      const result = await compressLogoToDataUrl(file, 1600, 1200000);
      draftLogo = { src: result.src, position: LOGO_POSITIONS.has(draftLogo.position) ? draftLogo.position : 'full' };
      renderDraftLogo();
      showMessage(formMessage, `Logo haute netteté prêt (${result.width}×${result.height} px, ${result.format}).`);
    } catch (error) {
      showMessage(formMessage, error.message || 'Impossible de traiter le logo.', true);
    } finally {
      logoInput.value = '';
    }
  });
  logoRemove?.addEventListener('click', () => {
    draftLogo = { src: '', position: 'full' };
    renderDraftLogo();
    showMessage(formMessage, 'Logo retiré.');
  });
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const description = String(fd.get('invoice_description') || '').trim();
    const payload = {
      nom: String(fd.get('nom')).trim(),
      pays: String(fd.get('pays')).trim() || null,
      province: String(fd.get('province')).trim() || null,
      ville: String(fd.get('ville')).trim() || null,
      commune: String(fd.get('commune')).trim() || null,
      quartier: String(fd.get('quartier')).trim() || null,
      avenue: String(fd.get('avenue')).trim() || null,
      public_phone: String(fd.get('public_phone') || '').trim() || null,
      categorie: String(fd.get('categorie')),
      sous_categorie: String(fd.get('sous_categorie')).trim() || null,
      compagnie_mere: motherSelect ? motherSelect.value : currentMother,
      visible_publiquement: Boolean(fd.get('visible_publiquement')),
      logo: draftLogo.src ? JSON.stringify({ src: draftLogo.src, position: draftLogo.position }) : null,
      detail_sections: normalizeDetailSections(draftDetailSections)
    };
    let error = null;
    let newSousCompagnieId = null;
    if (editingId) {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(editingId)) {
        ({ error } = await window.supabase.from('sous_compagnies').update(payload).eq('id', editingId));
        if (!error) {
          ({ error } = await window.supabase.from('companies').update({ invoice_description: description }).eq('sous_compagnie_id', editingId));
        }
      } else {
        ({ error } = await window.supabase.from('companies').update({
          nom: payload.nom,
          compagnie_mere: payload.compagnie_mere,
          categorie: payload.categorie,
          invoice_description: description
        }).eq('company_key', editingId));
        if (!error && editingSousCompagnieId) {
          ({ error } = await window.supabase.from('sous_compagnies').update(payload).eq('id', editingSousCompagnieId));
        }
      }
    } else {
      let inserted = null;
      ({ data: inserted, error } = await window.supabase.from('sous_compagnies').insert(payload).select('id').maybeSingle());
      newSousCompagnieId = inserted?.id || null;
      if (!error && newSousCompagnieId) {
        ({ error } = await window.supabase.from('companies').update({ invoice_description: description }).eq('sous_compagnie_id', newSousCompagnieId));
      }
    }
    if (!error) await loadCompanyDirectory(true);
    closeDetailDrawer();
    if (error) {
      showMessage(formMessage, `Impossible d’enregistrer l’entreprise : ${error.message}`, true);
      loadCounts();
      return;
    }
    if (formView) formView.hidden = true;
    if (subcompanySearchInput) subcompanySearchInput.value = '';
    showMessage(formMessage, '');
    showMessage(subcompanyMessage, `« ${payload.nom} » enregistrée${payload.visible_publiquement ? ' et publiée' : ' (non publique)'}.`);
    await loadSubcompanies(currentMother);
    loadCounts();
  });

  // expose supabase globally if not already
  if (!window.supabase && window.supabase === undefined) {
    // best-effort: stock.js defines supabase locally; rely on existing global if present
  }
})();
