import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';

const companies = {
  print: { name: 'BS PRINT', pharma: false },
  cafe: { name: 'BS CAFÉ', pharma: false },
  pharma: { name: 'BS PHARMA', pharma: true },
  tech: { name: 'BS TECH', pharma: false }
};
const searchParams = new URLSearchParams(window.location.search);
const hashParams = new URLSearchParams(window.location.hash.slice(1));
const requestedCompany = searchParams.get('company');
let inviteFlow = searchParams.get('invite') === '1'
  || ['invite', 'recovery'].includes(hashParams.get('type') || '');
let companyKey = companies[requestedCompany] ? requestedCompany : 'print';
let company = companies[companyKey];

const loginPanel = document.querySelector('#login-panel');
const sessionLockDialog = document.querySelector('#session-lock-dialog');
const sessionRenewalForm = document.querySelector('#session-renewal-form');
const sessionRenewalButton = document.querySelector('#session-renewal-button');
const sessionRenewalMessage = document.querySelector('#session-renewal-message');
const passwordResetPanel = document.querySelector('#password-reset-panel');
const passwordSetupPanel = document.querySelector('#password-setup-panel');
const inventoryPanel = document.querySelector('#inventory-panel');
const loginForm = document.querySelector('#login-form');
const loginSubmitButton = document.querySelector('#login-submit-button');
const passwordResetForm = document.querySelector('#password-reset-form');
const passwordResetMessage = document.querySelector('#password-reset-message');
const passwordResetSubmitButton = document.querySelector('#password-reset-submit-button');
const showPasswordResetButton = document.querySelector('#show-password-reset-button');
const backToLoginButton = document.querySelector('#back-to-login-button');
const passwordSetupForm = document.querySelector('#password-setup-form');
const passwordSetupMessage = document.querySelector('#password-setup-message');
const passwordSetupSubmitButton = document.querySelector('#password-setup-submit-button');
const productForm = document.querySelector('#product-form');
const productNameInput = productForm.querySelector('[name="name"]');
const productSkuInput = productForm.querySelector('[name="sku"]');
const productQuantityInput = productForm.querySelector('[name="quantity"]');
const productDetailsGrid = document.querySelector('#product-details-grid');
const productMatchMessage = document.querySelector('#product-match-message');
const saleForm = document.querySelector('#sale-form');
const salesPanel = document.querySelector('#sales-panel');
const salesRows = document.querySelector('#sales-rows');
const salesEmptyState = document.querySelector('#sales-empty-state');
const saleProductSelect = document.querySelector('#sale-product');
const saleQuantityInput = document.querySelector('#sale-quantity');
const saleReferenceUnitPrice = document.querySelector('#sale-reference-unit-price');
const saleUnitPriceInput = document.querySelector('#sale-unit-price');
const saleTotal = document.querySelector('#sale-total');
const saleMessage = document.querySelector('#sale-message');
const saleAddButton = document.querySelector('#sale-add-button');
const saleSubmitButton = document.querySelector('#sale-submit-button');
const saleCartRows = document.querySelector('#sale-cart-rows');
const saleCartEmptyState = document.querySelector('#sale-cart-empty-state');
const saleCartTotal = document.querySelector('#sale-cart-total');
const salesDateInput = document.querySelector('#sales-date');
const salesDateButton = document.querySelector('#sales-date-button');
const salesMonthInput = document.querySelector('#sales-month');
const salesMonthButton = document.querySelector('#sales-month-button');
const salesPeriodLabel = document.querySelector('#sales-period-label');
const salesPeriodTotal = document.querySelector('#sales-period-total');
const stockEntryDialog = document.querySelector('#stock-entry-dialog');
const inventoryDialog = document.querySelector('#inventory-dialog');
const salesHistoryDialog = document.querySelector('#sales-history-dialog');
const userAdminDialog = document.querySelector('#user-admin-dialog');
const openStockEntryButton = document.querySelector('#open-stock-entry-button');
const openInventoryButton = document.querySelector('#open-inventory-button');
const openSalesHistoryButton = document.querySelector('#open-sales-history-button');
const openUserAdminButton = document.querySelector('#open-user-admin-button');
const workspaceDialogs = [stockEntryDialog, inventoryDialog, salesHistoryDialog, userAdminDialog];
const inviteUserForm = document.querySelector('#invite-user-form');
const inviteUserPanel = document.querySelector('#user-admin-panel');
const inviteMessage = document.querySelector('#invite-message');
const inviteSubmitButton = document.querySelector('#invite-submit-button');
const companySelect = document.querySelector('#company-select');
const companySwitcher = document.querySelector('#company-switcher');
const offlineSyncBadge = document.querySelector('#offline-sync-badge');

function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem('bs_group_offline_sales') || '[]');
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue) {
  localStorage.setItem('bs_group_offline_sales', JSON.stringify(queue));
  updateOfflineBadge();
}

function updateOfflineBadge() {
  if (!offlineSyncBadge) return;
  const queue = getOfflineQueue();
  const isOnline = navigator.onLine;
  if (queue.length > 0) {
    offlineSyncBadge.textContent = `${queue.length} vente(s) en attente`;
    offlineSyncBadge.style.background = '#fef3f2';
    offlineSyncBadge.style.color = '#b42318';
    offlineSyncBadge.style.borderColor = '#f04438';
  } else {
    offlineSyncBadge.textContent = isOnline ? 'Tout synchronisé' : 'Mode hors-ligne (0 en attente)';
    offlineSyncBadge.style.background = '#eef2ef';
    offlineSyncBadge.style.color = '#32614f';
    offlineSyncBadge.style.borderColor = '#32614f';
  }
}

window.addEventListener('online', async () => {
  updateOfflineBadge();
  await syncOfflineSales();
});

window.addEventListener('offline', () => {
  updateOfflineBadge();
});

async function syncOfflineSales() {
  const queue = getOfflineQueue();
  if (queue.length === 0 || !navigator.onLine || !supabase) return;

  showMessage(saleMessage, 'Synchronisation des ventes en attente vers Supabase…');
  const remainingQueue = [];

  for (const saleBatch of queue) {
    const { error } = await supabase.rpc('record_sales', {
      p_items: saleBatch.items
    });
    if (error) {
      remainingQueue.push(saleBatch);
    }
  }

  saveOfflineQueue(remainingQueue);
  if (remainingQueue.length === 0) {
    showMessage(saleMessage, 'Toutes les ventes hors-ligne ont été synchronisées avec succès !');
    await Promise.all([loadProducts(), loadSales()]);
  } else {
    showMessage(saleMessage, `Échec partiel de synchronisation. Il reste ${remainingQueue.length} lot(s).`, true);
  }
  updateOfflineBadge();
}

const stockRows = document.querySelector('#stock-rows');
const searchInput = document.querySelector('#search-input');
const emptyState = document.querySelector('#empty-state');
const noResults = document.querySelector('#no-results');
const loginMessage = document.querySelector('#login-message');
const inventoryMessage = document.querySelector('#inventory-message');
const setupMessage = document.querySelector('#setup-message');
const productFormTitle = document.querySelector('#product-form-title');
const productSubmitButton = document.querySelector('#product-submit-button');
const productSubmitLabel = document.querySelector('#product-submit-label');
const productSubmitIcon = document.querySelector('#product-submit-icon');
const cancelEditButton = document.querySelector('#cancel-edit-button');
const roleLabels = { admin: 'Super administrateur', manager: 'Administrateur gestionnaire', viewer: 'Consultant' };
const idleTimeoutMs = 30 * 60 * 1000;
let supabase;
let products = [];
let profile;
let activeUserId;
let lockedUserId;
let sessionLocked = false;
let idleTimeoutId;
let lastActivityAt = 0;
let lastIdleTimerResetAt = 0;
let editingProductId = null;
let saleCart = [];
let currentSales = [];
let productsLoadRequestId = 0;
let salesLoadRequestId = 0;

const today = new Date();
salesDateInput.value = toDateInputValue(today);
salesMonthInput.value = salesDateInput.value.slice(0, 7);
let activeSalesRange = dateSalesRange(salesDateInput.value);

for (const [button, dialog] of [
  [openStockEntryButton, stockEntryDialog],
  [openInventoryButton, inventoryDialog],
  [openSalesHistoryButton, salesHistoryDialog],
  [openUserAdminButton, userAdminDialog]
]) {
  button.addEventListener('click', () => {
    if (!button.hidden && !dialog.open) dialog.showModal();
  });
}
for (const dialog of workspaceDialogs) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  });
}
document.querySelectorAll('[data-dialog-close]').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

companySelect.value = companyKey;
syncCompanyDisplay();
productForm.hidden = true;
saleForm.hidden = true;

if (SUPABASE_URL.includes('YOUR_PROJECT_ID') || SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_')) {
  setupMessage.hidden = false;
  setupMessage.textContent = 'Supabase n’est pas encore configuré. Ajoutez l’URL du projet et la clé publishable dans supabase-config.js.';
  loginSubmitButton.disabled = true;
} else {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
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

showPasswordResetButton.addEventListener('click', () => {
  loginPanel.hidden = true;
  passwordResetPanel.hidden = false;
  passwordResetForm.reset();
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
  showMessage(passwordResetMessage, 'Envoi du lien…');
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: 'https://bsgroupasbl.github.io/stock.html?invite=1'
  });
  passwordResetSubmitButton.disabled = false;
  if (error) {
    showMessage(passwordResetMessage, friendlyError(error), true);
    return;
  }
  showMessage(passwordResetMessage, 'Si cette adresse est associée à un compte, un lien de réinitialisation a été envoyé.');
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

document.querySelector('#logout-button').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) showMessage(inventoryMessage, friendlyError(error), true);
});

companySelect.addEventListener('change', async () => {
  if (profile?.role !== 'admin' || !companies[companySelect.value]) return;
  companyKey = companySelect.value;
  syncCompanyDisplay();
  cancelEdit();
  clearSaleCart();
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
      role
    }
  });

  inviteSubmitButton.disabled = false;
  if (error) {
    showMessage(inviteMessage, await inviteUserErrorMessage(data, error), true);
    return;
  }

  inviteUserForm.reset();
  showMessage(inviteMessage, `Invitation envoyée à ${email}.`);
});

cancelEditButton.addEventListener('click', cancelEdit);

productForm.addEventListener('input', syncProductEntryMode);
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
    const { error } = await supabase.rpc('add_inventory_stock', {
      p_inventory_id: existingProduct.id,
      p_quantity: quantity
    });
    if (error) {
      syncProductEntryMode();
      showMessage(inventoryMessage, friendlyError(error), true);
      return;
    }

    productForm.reset();
    const refreshed = await loadProducts();
    if (refreshed) showMessage(inventoryMessage, `${quantity} ${existingProduct.unit} ajouté(s) à « ${existingProduct.name} ».`);
    return;
  }

  const formData = new FormData(productForm);
  const productData = {
    name: String(formData.get('name')).trim(),
    sku: String(formData.get('sku')).trim(),
    quantity: Number(formData.get('quantity')),
    unit: String(formData.get('unit')).trim(),
    unit_price: Number(formData.get('unit_price')),
    threshold: Number(formData.get('threshold')),
    batch: String(formData.get('batch')).trim(),
    expiry: String(formData.get('expiry')) || null
  };
  const { error } = editingProductId
    ? await supabase.from('inventory').update(productData).eq('id', editingProductId).eq('company', companyKey)
    : await supabase.from('inventory').insert({ ...productData, company: companyKey });
  if (error) {
    showMessage(inventoryMessage, friendlyError(error), true);
    return;
  }
  cancelEdit();
  const refreshed = await loadProducts();
  if (refreshed) showMessage(inventoryMessage, 'Article ajouté au stock.');
});

saleProductSelect.addEventListener('change', () => {
  const product = products.find((item) => item.id === saleProductSelect.value);
  saleUnitPriceInput.value = String(Number(product?.unit_price || 0));
  renderSaleEstimate();
});
saleQuantityInput.addEventListener('input', renderSaleEstimate);
saleUnitPriceInput.addEventListener('input', renderSaleEstimate);
saleAddButton.addEventListener('click', addSaleCartItem);
saleCartRows.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action="remove-sale"]');
  if (!button) return;
  saleCart.splice(Number(button.dataset.id), 1);
  renderSaleCart();
  showMessage(saleMessage, '');
});
saleSubmitButton.addEventListener('click', async () => {
  if (saleCart.length === 0) {
    showMessage(saleMessage, 'Ajoutez au moins un produit à la vente.', true);
    return;
  }

  const saleItems = saleCart.map((item) => ({
    inventory_id: item.inventoryId,
    quantity: item.quantity,
    unit_price: item.unitPrice
  }));

  if (!navigator.onLine || !supabase) {
    // Mode hors-ligne : stocker dans localStorage
    const queue = getOfflineQueue();
    queue.push({ items: saleItems, createdAt: new Date().toISOString() });
    saveOfflineQueue(queue);

    clearSaleCart();
    saleForm.reset();
    saleQuantityInput.value = '1';
    saleAddButton.disabled = false;
    saleSubmitButton.disabled = false;
    showMessage(saleMessage, 'Enregistré en local, en attente d’envoi (hors-ligne).');
    return;
  }

  saleAddButton.disabled = true;
  saleSubmitButton.disabled = true;
  showMessage(saleMessage, 'Enregistrement de la vente…');
  try {
    const { error } = await supabase.rpc('record_sales', {
      p_items: saleItems
    });
    if (error) {
      saleAddButton.disabled = false;
      saleSubmitButton.disabled = false;
      renderSaleCart();
      showMessage(saleMessage, friendlySaleError(error), true);
      return;
    }
  } catch (err) {
    // Si fetch échoue (hors-ligne ou coupure réseau non détectée par navigator.onLine)
    const queue = getOfflineQueue();
    queue.push({ items: saleItems, createdAt: new Date().toISOString() });
    saveOfflineQueue(queue);

    clearSaleCart();
    saleForm.reset();
    saleQuantityInput.value = '1';
    saleAddButton.disabled = false;
    saleSubmitButton.disabled = false;
    showMessage(saleMessage, 'Réseau injoignable : vente enregistrée en local, en attente d’envoi.');
    return;
  }

  clearSaleCart();
  saleForm.reset();
  saleQuantityInput.value = '1';
  saleUnitPriceInput.value = String(Number(products.find((item) => item.id === saleProductSelect.value)?.unit_price || 0));
  const [, salesRefreshed] = await Promise.all([loadProducts(), loadSales()]);
  if (salesRefreshed) showMessage(saleMessage, 'Vente enregistrée et stock mis à jour.');
});
document.querySelector('#refresh-page-button').addEventListener('click', async () => {
  if (!supabase) {
    window.location.reload();
    return;
  }
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) {
    window.location.reload();
    return;
  }
  const { data: sessionProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('user_id', session.user.id)
    .maybeSingle();

  if (sessionProfile && sessionProfile.role !== 'admin') {
    await showInventory(session.user.id);
    showMessage(inventoryMessage, 'Page actualisée.');
  } else {
    window.location.reload();
  }
});

salesDateButton.addEventListener('click', async () => {
  const range = dateSalesRange(salesDateInput.value);
  if (!range) {
    showMessage(saleMessage, 'Choisissez une date valide.', true);
    return;
  }
  activeSalesRange = range;
  await loadSales();
});
salesMonthButton.addEventListener('click', async () => {
  const range = monthSalesRange(salesMonthInput.value);
  if (!range) {
    showMessage(saleMessage, 'Choisissez un mois valide.', true);
    return;
  }
  activeSalesRange = range;
  await loadSales();
});
document.querySelector('#export-csv-button').addEventListener('click', () => {
  exportSalesFile('csv');
});
document.querySelector('#export-excel-button').addEventListener('click', () => {
  exportSalesFile('excel');
});

function exportSalesFile(format) {
  if (!currentSales || currentSales.length === 0) {
    showMessage(saleMessage, 'Aucune vente à exporter pour cette période.', true);
    return;
  }
  const headers = ['Date', 'Article', 'Quantité', 'Prix unitaire (CDF)', 'Prix unitaire (USD)', 'Total (CDF)', 'Total (USD)', 'Validé par'];
  const rows = currentSales.map((sale) => {
    const cdf = Number(sale.unit_price || 0);
    const usd = cdf / usdRate;
    const totCdf = Number(sale.total_amount || 0);
    const totUsd = totCdf / usdRate;
    return [
      new Date(sale.sold_at).toLocaleString('fr-CD'),
      `"${String(sale.item_name || '').replace(/"/g, '""')}"`,
      sale.quantity,
      cdf.toFixed(2),
      usd.toFixed(2),
      totCdf.toFixed(2),
      totUsd.toFixed(2),
      `"${String(sale.sold_by_name || '—').replace(/"/g, '""')}"`
    ];
  });

  const content = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const mime = format === 'excel' ? 'application/vnd.ms-excel;charset=utf-8;' : 'text/csv;charset=utf-8;';
  const ext = format === 'excel' ? 'xls' : 'csv';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `ventes_bs_group_${salesPeriodLabel.textContent.replace(/[^a-zA-Z0-9]/g, '_')}.${ext}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  showMessage(saleMessage, `Rapport exporté avec succès en ${ext.toUpperCase()}.`);
}

salesRows.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action="print-invoice"]');
  if (button) printInvoice(button.dataset.id);
});

searchInput.addEventListener('input', renderProducts);

stockRows.addEventListener('click', async (event) => {
  if (profile.role === 'viewer') return;
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const product = products.find((item) => item.id === button.dataset.id);
  if (!product) return;

  if (button.dataset.action === 'edit') {
    startEditing(product);
    return;
  }

  let request;
  if (button.dataset.action === 'remove') {
    request = supabase.from('inventory').delete().eq('id', product.id);
  } else {
    const change = button.dataset.action === 'increase' ? 1 : -1;
    request = supabase.from('inventory')
      .update({ quantity: Math.max(0, product.quantity + change) })
      .eq('id', product.id);
  }
  const { error } = await request;
  if (error) {
    showMessage(inventoryMessage, friendlyError(error), true);
    return;
  }
  await loadProducts();
});

async function initialize() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    showMessage(loginMessage, friendlyError(error), true);
    return;
  }
  if (session) {
    if (inviteFlow) showPasswordSetup();
    else {
      const { data: sessionProfile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (profileError || !sessionProfile) {
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        const message = profileError
          ? friendlyError(profileError)
          : 'Aucun rôle n’est attribué à ce compte.';
        showMessage(loginMessage, signOutError ? `${message} ${friendlyError(signOutError)}` : message, true);
      } else if (sessionProfile.role === 'admin') {
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        if (signOutError) {
          showMessage(loginMessage, friendlyError(signOutError), true);
        } else {
          showMessage(loginMessage, 'Pour votre sécurité, saisissez vos identifiants pour ouvrir la session administrateur.');
        }
      } else {
        await showInventory(session.user.id);
      }
    }
  }

  supabase.auth.onAuthStateChange((event, sessionUpdate) => {
    if (sessionUpdate && event === 'SIGNED_IN') {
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
  button.disabled = true;
  showMessage(message, pendingMessage);
  const formData = new FormData(form);
  const { data, error } = await supabase.functions.invoke('login-by-name', {
    body: {
      first_name: String(formData.get('first_name')).trim(),
      last_name: String(formData.get('last_name')).trim(),
      password: String(formData.get('password'))
    }
  });
  button.disabled = false;
  if (error || !data?.session) {
    showMessage(message, data?.error || await loginFunctionErrorMessage(error), true);
    return;
  }

  const { error: sessionError } = await supabase.auth.setSession(data.session);
  if (sessionError) {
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

  const { data, error } = await supabase
    .from('profiles')
    .select('company, role, first_name, last_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) {
    await supabase.auth.signOut();
    const message = error ? friendlyError(error) : 'Aucun rôle n’est attribué à ce compte.';
    if (sessionLocked) showMessage(sessionRenewalMessage, message, true);
    else showMessage(loginMessage, message, true);
    return;
  }

  activeUserId = userId;
  profile = data;
  if (profile.role !== 'admin') companyKey = profile.company;
  companySelect.value = companyKey;
  syncCompanyDisplay();
  loginPanel.hidden = true;
  passwordResetPanel.hidden = true;
  passwordSetupPanel.hidden = true;
  inventoryPanel.hidden = false;
  companySwitcher.hidden = profile.role !== 'admin';
  inviteUserPanel.hidden = profile.role !== 'admin';
  productForm.hidden = profile.role === 'viewer';
  openStockEntryButton.hidden = profile.role === 'viewer';
  openUserAdminButton.hidden = profile.role !== 'admin';
  salesPanel.hidden = false;
  saleForm.hidden = false;
  document.querySelector('#user-role').textContent = roleLabels[profile.role] || '';
  showMessage(loginMessage, '');
  if (sessionLocked) {
    sessionLocked = false;
    lockedUserId = undefined;
    sessionLockDialog.close();
    showMessage(sessionRenewalMessage, '');
  }
  resetIdleTimer();
  await Promise.all([loadProducts(), loadSales()]);
}

function showLogin() {
  window.clearTimeout(idleTimeoutId);
  idleTimeoutId = undefined;
  sessionLocked = false;
  activeUserId = undefined;
  lockedUserId = undefined;
  lastActivityAt = 0;
  if (sessionLockDialog.open) sessionLockDialog.close();
  closeWorkspaceDialogs();
  cancelEdit();
  profile = undefined;
  companySwitcher.hidden = true;
  inviteUserPanel.hidden = true;
  salesPanel.hidden = true;
  passwordResetPanel.hidden = true;
  passwordSetupPanel.hidden = true;
  inviteUserForm.reset();
  showMessage(inviteMessage, '');
  showMessage(saleMessage, '');
  clearSaleCart();
  inventoryPanel.hidden = true;
  loginPanel.hidden = false;
  loginForm.reset();
  products = [];
  stockRows.replaceChildren();
  salesRows.replaceChildren();
  showMessage(inventoryMessage, '');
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
  window.clearTimeout(idleTimeoutId);
  idleTimeoutId = undefined;
  sessionRenewalForm.reset();
  showMessage(sessionRenewalMessage, 'Session fermée après 30 minutes sans activité. Saisissez vos identifiants pour reprendre.');
  if (!sessionLockDialog.open) sessionLockDialog.showModal();

  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) {
    showMessage(sessionRenewalMessage, `La session est verrouillée à l’écran, mais sa fermeture a échoué : ${friendlyError(error)}`, true);
  }
}

function closeWorkspaceDialogs() {
  for (const dialog of workspaceDialogs) {
    if (dialog.open) dialog.close();
  }
}

function syncCompanyDisplay() {
  company = companies[companyKey] || companies.print;
  companyKey = companies[companyKey] ? companyKey : 'print';
  document.querySelector('#inventory-company').textContent = company.name;
  document.querySelector('#batch-field').hidden = !company.pharma;
  document.querySelector('#expiry-field').hidden = !company.pharma;
  if (companySelect.value !== companyKey) companySelect.value = companyKey;
}

async function loadProducts() {
  const requestId = ++productsLoadRequestId;
  showMessage(inventoryMessage, 'Chargement du stock…');
  const { data, error } = await supabase
    .from('inventory')
    .select('id, name, sku, quantity, unit, unit_price, threshold, batch, expiry')
    .eq('company', companyKey)
    .order('name');
  if (error) {
    if (requestId === productsLoadRequestId) showMessage(inventoryMessage, friendlyError(error), true);
    return false;
  }
  if (requestId !== productsLoadRequestId) return false;
  products = data || [];
  showMessage(inventoryMessage, '');
  syncProductEntryMode();
  populateSaleProducts();
  renderProducts();
  return true;
}

async function loadSales() {
  if (!activeSalesRange) return false;
  const requestId = ++salesLoadRequestId;
  const salesRange = activeSalesRange;
  const salesCompany = companyKey;
  const pageSize = 1000;
  const sales = [];
  showMessage(saleMessage, 'Chargement des ventes…');

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('sales')
      .select('id, item_name, quantity, unit_price, total_amount, sold_at, sold_by_name, sale_batch_id, batch_position')
      .eq('company', salesCompany)
      .gte('sold_at', salesRange.start)
      .lt('sold_at', salesRange.end)
      .order('sold_at', { ascending: false })
      .order('sale_batch_id', { ascending: false })
      .order('batch_position', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (requestId !== salesLoadRequestId) return false;
    if (error) {
      const schemaColumns = ['sold_by_name', 'sale_batch_id', 'batch_position'];
      const migrationRequired = schemaColumns.some((column) => error.message?.includes(column));
      const message = migrationRequired
        ? `Mise à jour SQL requise (supabase/upgrade-companies-sales.sql) : ${error.message}`
        : friendlyError(error);
      showMessage(saleMessage, message, true);
      return false;
    }

    sales.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  renderSales(sales, salesRange);
  showMessage(saleMessage, '');
  return true;
}

function renderSales(sales, salesRange) {
  currentSales = sales;
  salesRows.replaceChildren();
  salesEmptyState.hidden = sales.length > 0;
  salesPeriodLabel.textContent = salesRange.label;
  const totalCdf = sales.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0);
  const totalUsd = totalCdf / usdRate;
  salesPeriodTotal.textContent = `${totalCdf.toLocaleString('fr-CD', { maximumFractionDigits: 2 })} CDF (~${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD)`;
  const printedInvoices = new Set();
  for (const sale of sales) {
    const row = document.createElement('tr');
    addCell(row, new Date(sale.sold_at).toLocaleString('fr-CD'));
    addCell(row, sale.item_name);
    addCell(row, String(sale.quantity));
    const unitPriceCdf = Number(sale.unit_price || 0);
    const unitPriceUsd = unitPriceCdf / usdRate;
    const totalAmountCdf = Number(sale.total_amount || 0);
    const totalAmountUsd = totalAmountCdf / usdRate;
    addCell(row, `${unitPriceCdf.toLocaleString('fr-CD', { maximumFractionDigits: 2 })} CDF`);
    addCell(row, `${unitPriceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`);
    addCell(row, `${totalAmountCdf.toLocaleString('fr-CD', { maximumFractionDigits: 2 })} CDF`);
    addCell(row, `${totalAmountUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`);
    addCell(row, sale.sold_by_name || '—');
    const invoiceCell = document.createElement('td');
    if (!printedInvoices.has(sale.sale_batch_id)) {
      invoiceCell.append(createActionButton('Imprimer', 'print-invoice', sale.sale_batch_id, `Imprimer la facture de ${sale.item_name}`));
      printedInvoices.add(sale.sale_batch_id);
    }
    row.append(invoiceCell);
    salesRows.append(row);
  }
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

function dateSalesRange(value) {
  const [year, month, day] = String(value || '').split('-').map(Number);
  if (!year || !month || !day) return null;
  const start = new Date(year, month - 1, day);
  if (toDateInputValue(start) !== value) return null;
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    label: `Ventes du ${start.toLocaleDateString('fr-CD')}`
  };
}

function monthSalesRange(value) {
  const [year, month] = String(value || '').split('-').map(Number);
  if (!year || month < 1 || month > 12) return null;
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    label: `Ventes de ${start.toLocaleDateString('fr-CD', { month: 'long', year: 'numeric' })}`
  };
}

function printInvoice(batchId) {
  const sales = currentSales.filter((sale) => sale.sale_batch_id === batchId);
  if (sales.length === 0) {
    showMessage(saleMessage, 'Aucune ligne trouvée pour cette facture.', true);
    return;
  }

  const invoice = document.createElement('main');
  invoice.id = 'invoice-print';
  const title = document.createElement('h1');
  title.textContent = 'Facture de vente';
  invoice.append(title);
  const companyName = document.createElement('p');
  companyName.textContent = company.name;
  invoice.append(companyName);
  const date = document.createElement('p');
  date.textContent = `Date : ${new Date(sales[0].sold_at).toLocaleString('fr-CD')}`;
  invoice.append(date);
  const seller = document.createElement('p');
  seller.textContent = `Validé par : ${sales[0].sold_by_name || '—'}`;
  invoice.append(seller);

  const table = document.createElement('table');
  const header = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const label of ['Article', 'Quantité', 'Prix unitaire', 'Total']) addCell(headerRow, label);
  header.append(headerRow);
  table.append(header);
  const body = document.createElement('tbody');
  let total = 0;
  for (const sale of sales) {
    const row = document.createElement('tr');
    addCell(row, sale.item_name);
    addCell(row, String(sale.quantity));
    addCell(row, formatCdf(sale.unit_price));
    addCell(row, formatCdf(sale.total_amount));
    total += Number(sale.total_amount || 0);
    body.append(row);
  }
  table.append(body);
  invoice.append(table);
  const totalLine = document.createElement('p');
  totalLine.className = 'invoice-total';
  totalLine.textContent = `Total : ${formatCdf(total)}`;
  invoice.append(totalLine);
  document.body.append(invoice);

  const removeInvoice = () => invoice.remove();
  window.addEventListener('afterprint', removeInvoice, { once: true });
  window.print();
  window.setTimeout(removeInvoice, 1000);
}

function populateSaleProducts() {
  const selectedId = saleProductSelect.value;
  saleProductSelect.replaceChildren();
  for (const product of products) {
    const option = document.createElement('option');
    option.value = product.id;
    option.textContent = `${product.name} · ${product.quantity} ${product.unit}`;
    saleProductSelect.append(option);
  }
  if (products.some((product) => product.id === selectedId)) saleProductSelect.value = selectedId;
  if (products.length === 0) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Aucun article en stock';
    saleProductSelect.append(option);
  }
  const selectedProduct = products.find((item) => item.id === saleProductSelect.value);
  if (selectedProduct && saleUnitPriceInput.value.trim() === '') {
    saleUnitPriceInput.value = String(Number(selectedProduct.unit_price || 0));
  }
  renderSaleEstimate();
}

function renderSaleEstimate() {
  const product = products.find((item) => item.id === saleProductSelect.value);
  const referenceUnitPrice = Number(product?.unit_price || 0);
  const unitPrice = Number(saleUnitPriceInput.value);
  const quantity = Math.max(0, Number(saleQuantityInput.value) || 0);
  saleReferenceUnitPrice.textContent = formatCdf(referenceUnitPrice);
  saleTotal.textContent = formatCdf(Number.isFinite(unitPrice) ? unitPrice * quantity : 0);
  saleAddButton.disabled = !product || !profile;
  renderSaleCart();
}

function addSaleCartItem() {
  const product = products.find((item) => item.id === saleProductSelect.value);
  const quantity = Number(saleQuantityInput.value);
  const unitPrice = Number(saleUnitPriceInput.value);
  if (!product || !Number.isInteger(quantity) || quantity <= 0
    || saleUnitPriceInput.value.trim() === '' || !Number.isFinite(unitPrice) || unitPrice < 0) {
    showMessage(saleMessage, 'Choisissez un article, une quantité et un prix unitaire valides.', true);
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
    unitPrice
  });
  renderSaleCart();
  saleQuantityInput.value = '1';
  saleUnitPriceInput.value = String(Number(product.unit_price || 0));
  showMessage(saleMessage, `« ${product.name} » ajouté à la vente.`);
  renderSaleEstimate();
}

function renderSaleCart() {
  saleCartRows.replaceChildren();
  saleCartEmptyState.hidden = saleCart.length > 0;
  saleSubmitButton.disabled = saleCart.length === 0 || !profile;
  let total = 0;

  saleCart.forEach((item, index) => {
    const row = document.createElement('tr');
    addCell(row, item.name);
    addCell(row, `${item.quantity} ${item.unit}`);
    addCell(row, formatCdf(item.unitPrice));
    const lineTotal = item.quantity * item.unitPrice;
    total += lineTotal;
    addCell(row, formatCdf(lineTotal));
    const actionCell = document.createElement('td');
    actionCell.append(createActionButton('Retirer', 'remove-sale', String(index), `Retirer ${item.name} de la vente`));
    row.append(actionCell);
    saleCartRows.append(row);
  });
  saleCartTotal.textContent = formatCdf(total);
}

function clearSaleCart() {
  saleCart = [];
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
    addCell(row, product.expiry || '—');

    const quantityCell = document.createElement('td');
    if (profile.role === 'viewer') {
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
    addCell(row, formatCdf(product.unit_price));

    const statusCell = document.createElement('td');
    const status = document.createElement('span');
    const isLow = product.quantity <= product.threshold;
    status.className = isLow ? 'stock-status low' : 'stock-status';
    status.textContent = isLow ? 'À réapprovisionner' : 'Disponible';
    statusCell.append(status);
    row.append(statusCell);

    const actionCell = document.createElement('td');
    if (profile.role !== 'viewer') {
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      actions.append(
        createActionButton('Modifier', 'edit', product.id, `Modifier ${product.name}`),
        createActionButton('×', 'remove', product.id, `Supprimer ${product.name}`)
      );
      actionCell.append(actions);
    }
    row.append(actionCell);
    stockRows.append(row);
  }
}

function startEditing(product) {
  editingProductId = product.id;
  productQuantityInput.min = '0';
  productForm.elements.name.value = product.name;
  productForm.elements.sku.value = product.sku || '';
  productForm.elements.quantity.value = product.quantity;
  productForm.elements.unit.value = product.unit;
  productForm.elements.unit_price.value = product.unit_price || 0;
  productForm.elements.threshold.value = product.threshold;
  productForm.elements.batch.value = product.batch || '';
  productForm.elements.expiry.value = product.expiry || '';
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
  productForm.elements.unit_price.value = '0';
  syncProductEntryMode();
  cancelEditButton.hidden = true;
}

function addCell(row, text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  row.append(cell);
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

function formatCdf(value) {
  const cdf = Number(value || 0);
  const usd = cdf / usdRate;
  return `${cdf.toLocaleString('fr-CD', { maximumFractionDigits: 2 })} CDF (~${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD)`;
}
const usdRate = 2800; // Taux de change indicatif CDF/USD pour affichage dual

function formatMoney(value) {
  const cdf = Number(value || 0);
  const usd = cdf / usdRate;
  return `${cdf.toLocaleString('fr-CD', { maximumFractionDigits: 2 })} CDF (~${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD)`;
}


async function loginFunctionErrorMessage(error) {
  const response = error?.context;
  if (response instanceof Response) {
    if (response.status === 404) return 'La fonction login-by-name est introuvable. Vérifiez son nom et son déploiement.';
    if (response.status === 401) return 'Prénom, nom ou mot de passe incorrect, ou compte non confirmé dans Supabase Auth.';
    try {
      const body = await response.clone().json();
      if (body?.error) return body.error;
    } catch {
      return `Erreur de connexion Supabase (${response.status}). Consultez les logs de login-by-name.`;
    }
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

function normalizeRole(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'administrateur gestionnaire' || normalized === 'responsable' || normalized === 'manager') return 'manager';
  if (normalized === 'consultant' || normalized === 'consultation' || normalized === 'viewer') return 'viewer';
  return normalized;
}

function normalizeCompany(value) {
  const normalized = String(value || '').trim().toLowerCase();
  const aliases = {
    'bs print': 'print',
    'bs café': 'cafe',
    'bs cafe': 'cafe',
    'bs pharma': 'pharma',
    'bs tech': 'tech',
    print: 'print',
    cafe: 'cafe',
    pharma: 'pharma',
    tech: 'tech'
  };
  return aliases[normalized] || normalized;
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

function friendlyError(error) {
  if (error.code === '42501' || error.code === 'PGRST301') {
    return 'Accès refusé. Vérifiez le rôle du compte et les règles de sécurité Supabase.';
  }
  return error.message || 'Une erreur est survenue. Réessayez.';
}
