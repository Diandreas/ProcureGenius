/**
 * Help centre documentation — Procura Santé (English).
 * Mirrors documentation.js (same categories and article ids).
 */

export const documentationCategories = [
  { id: 'getting-started', title: 'Getting started', description: 'First steps in Procura Santé', iconSrc: '/icon/dashboard.png', icon: 'Rocket', color: '#2563eb' },
  { id: 'reception', title: 'Reception and patients', description: 'Register a patient, manage the waiting queue', iconSrc: '/icon/reception.svg', icon: 'People', color: '#2563eb' },
  { id: 'care', title: 'Care', description: 'Consultations, maternity, vaccination, documents', iconSrc: '/icon/consultation.svg', icon: 'People', color: '#2563eb' },
  { id: 'laboratory', title: 'Laboratory and imaging', description: 'Orders, results, reagents, subcontracting', iconSrc: '/icon/laboratory.svg', icon: 'Inventory', color: '#2563eb' },
  { id: 'pharmacy', title: 'Pharmacy and stock', description: 'Dispensing, batches, expiry dates, inventory', iconSrc: '/icon/pharmacy.svg', icon: 'Inventory', color: '#2563eb' },
  { id: 'billing', title: 'Billing and cash desk', description: 'Collect payments, deposits, Mobile Money, patient balances', iconSrc: '/icon/bill.png', icon: 'Receipt', color: '#2563eb' },
  { id: 'followup', title: 'Patient follow-up and analytics', description: 'Reminders, indicators, revenue', iconSrc: '/icon/patient-followup.svg', icon: 'Lightbulb', color: '#2563eb' },
  { id: 'settings', title: 'Settings and accounts', description: 'Facility, users and roles, support', iconSrc: '/icon/setting.png', icon: 'Settings', color: '#2563eb' },
];

const a = (id, category, title, content, keywords, relatedTopics) => ({ id, category, title, content, keywords, relatedTopics });

export const documentationArticles = [
  a('getting-started-intro', 'getting-started', 'Welcome to Procura Santé', `
# Welcome to Procura Santé

Procura Santé manages your health centre, from reception to the cash desk, including care, laboratory and pharmacy.

## A patient's journey
1. **Reception**: the patient is registered (or found) and added to the waiting queue.
2. **Care**: the doctor or nurse opens the consultation and prescribes exams or drugs.
3. **Technical services**: laboratory and imaging receive orders and enter results.
4. **Pharmacy**: prescribed drugs are dispensed and taken out of stock.
5. **Cash desk**: services are invoiced and collected (cash or Mobile Money).

## What you see depends on your role
Each account has a role. The menu only shows the modules useful for that role.
`, ['start', 'introduction', 'welcome', 'role'], ['getting-started-navigation', 'getting-started-dashboard']),
  a('getting-started-navigation', 'getting-started', 'Finding your way around', `
# Finding your way around

- **Left menu**: modules grouped by step (Reception & patients, Care, Technical services, Pharmacy, Management, Settings).
- **Header**: page title, **Report a problem** button, your account.
- **On a phone**: bottom bar for the main modules, round button for quick actions.
`, ['menu', 'navigation', 'mobile'], ['getting-started-intro']),
  a('getting-started-dashboard', 'getting-started', 'Reading the dashboard', `
# Reading the dashboard

Tabs: **Activity** (patients, consultations, exams, dispensing), **Revenue** (revenue by department, only for accounts allowed to see analytics), **Patients**. Amounts are in FCFA without decimals; chart dates are DD/MM.
`, ['dashboard', 'kpi', 'revenue'], ['followup-analytics']),
  a('reception-patient', 'reception', 'Register a new patient', `
# Register a new patient

1. Open **Patients** and click **New patient**.
2. Enter at least last name, first name, sex, date of birth and phone number.
3. Save: a file number is assigned automatically.

Search first by name or phone to avoid duplicates.
`, ['patient', 'file', 'duplicate'], ['reception-queue']),
  a('reception-queue', 'reception', 'Manage the waiting queue', `
# Manage the waiting queue

**Reception and waiting queue** lists today's visits with their status. Click **New visit**, choose the patient and the reason; the patient appears in the queue with arrival time and waiting time.
`, ['queue', 'visit', 'reception', 'waiting'], ['reception-patient', 'care-consultation']),
  a('care-consultation', 'care', 'Carry out a consultation', `
# Carry out a consultation

Enter vital signs, reason, clinical exam and diagnosis; prescribe laboratory exams, imaging or drugs (sent directly to the department); close the consultation so the services can be invoiced.
`, ['consultation', 'diagnosis', 'prescription'], ['laboratory-orders', 'pharmacy-dispensing', 'billing-collect']),
  a('care-maternity-vaccination', 'care', 'Maternity and vaccination', `
# Maternity and vaccination

Track antenatal visits, deliveries and postnatal care. Record administered vaccines (vaccine, batch, date); upcoming boosters appear in patient follow-up. Certificates and reports are in **Medical documents**.
`, ['maternity', 'pregnancy', 'vaccine', 'booster'], ['followup-relances']),
  a('laboratory-orders', 'laboratory', 'Process an exam order', `
# Process an exam order

Open **Laboratory > Orders**, record the sample, enter results (out-of-range values are flagged) and validate: the report is available as PDF. Exams not performed on site can be sent to a partner lab (**Subcontracting**).
`, ['laboratory', 'exam', 'result', 'subcontracting'], ['laboratory-reagents']),
  a('laboratory-reagents', 'laboratory', 'Opened reagents and quality control', `
# Opened reagents and quality control

Track opened reagent vials (opening date, stability, use-by date). Expired reagents are flagged. Imaging orders arrive in **Imaging**.
`, ['reagent', 'quality control', 'imaging'], ['laboratory-orders']),
  a('pharmacy-dispensing', 'pharmacy', 'Dispense drugs', `
# Dispense drugs

Open **Dispensing**, check quantities, pick the batch (earliest expiry proposed) and validate: stock is updated and the dispensing is added to the patient's invoice.
`, ['pharmacy', 'dispensing', 'prescription'], ['pharmacy-stock']),
  a('pharmacy-stock', 'pharmacy', 'Stock, batches and expiry', `
# Stock, batches and expiry

**Stock and batches** lists drugs, consumables and reagents. Use **Receiving** for deliveries and **Inventory** for counts. Low stock and batches close to expiry are flagged. Service prices are managed in **Billing > Service rates**.
`, ['stock', 'batch', 'expiry', 'inventory', 'store'], ['pharmacy-dispensing', 'billing-rates']),
  a('billing-collect', 'billing', 'Collect a payment', `
# Collect a payment

**Billing** opens on the **To collect** tab (unpaid invoices, oldest first). Open the invoice, click **Collect**, choose **Cash** or **Mobile Money** (operator MTN MoMo or Orange Money plus the mandatory **transaction number**), validate and print the receipt.

Statuses: To collect, Deposit paid, Overdue, Paid.
`, ['collect', 'payment', 'mobile money', 'momo', 'receipt'], ['billing-deposit', 'billing-cashbox']),
  a('billing-deposit', 'billing', 'Deposits and patient balances', `
# Deposits and patient balances

A patient can pay part of an invoice; it becomes "Deposit paid". **Patient balances** lists patients who still owe money, with amount due and age of the oldest unpaid invoice.
`, ['deposit', 'balance', 'unpaid'], ['billing-collect', 'followup-relances']),
  a('billing-cashbox', 'billing', 'Daily cash desk', `
# Daily cash desk

The **Daily cash desk** tab sums today's payments: Cash, Mobile Money and Total collected, plus invoices issued today.
`, ['cash desk', 'closing', 'total'], ['billing-collect']),
  a('billing-rates', 'billing', 'Service rates', `
# Service rates

**Billing > Service rates** lists consultation and procedure prices. New rates apply to invoices created afterwards. Printable price lists are in **Price lists and PDF catalogues**.
`, ['rate', 'price', 'service'], ['billing-collect']),
  a('followup-relances', 'followup', 'Follow up with patients', `
# Follow up with patients

**Patient follow-up** gathers patients to contact: scheduled check-ups, vaccine boosters, results to hand over, unpaid invoices. Record the outcome of each call.
`, ['reminder', 'follow-up', 'sms', 'crm'], ['billing-deposit']),
  a('followup-analytics', 'followup', 'Analytics and revenue', `
# Analytics and revenue

**Analytics** (authorised accounts): revenue, exams by status and type, prescribers, stock. **Accounting** (administrators and accountants) generates journal entries automatically from invoices and payments.
`, ['analytics', 'revenue', 'accounting'], ['getting-started-dashboard']),
  a('settings-facility', 'settings', 'Facility information', `
# Facility information

In **Settings > Facility**, enter the health centre name, address, phone and logo, shown on invoices and reports. Default currency is FCFA; default VAT rate is 0%.
`, ['settings', 'facility', 'logo', 'currency', 'vat'], ['settings-users']),
  a('settings-users', 'settings', 'Users and roles', `
# Users and roles

Administrators create staff accounts in **Users and roles**. Choosing a role pre-selects its modules; adjust modules and rights if needed. The **Report a problem** button creates a support ticket, followed in **Support**.
`, ['user', 'role', 'permissions', 'support'], ['settings-facility']),
];

// Search function for English documentation
export const searchDocumentation = (query) => {
  if (!query || query.trim() === '') {
    return [];
  }

  const searchTerms = query.toLowerCase().split(' ').filter(term => term.length > 2);

  return documentationArticles
    .map(article => {
      let score = 0;
      const searchableText = `${article.title} ${article.content} ${article.keywords.join(' ')}`.toLowerCase();

      searchTerms.forEach(term => {
        if (article.title.toLowerCase().includes(term)) {
          score += 10;
        }
        if (article.keywords.some(keyword => keyword.toLowerCase().includes(term))) {
          score += 5;
        }
        const contentMatches = (searchableText.match(new RegExp(term, 'g')) || []).length;
        score += contentMatches;
      });

      return { ...article, searchScore: score };
    })
    .filter(article => article.searchScore > 0)
    .sort((a, b) => b.searchScore - a.searchScore);
};

// Get category by ID
export const getCategoryById = (categoryId) => {
  return documentationCategories.find(cat => cat.id === categoryId);
};

// Get article by ID
export const getArticleById = (articleId) => {
  return documentationArticles.find(article => article.id === articleId);
};

// Get related articles
export const getRelatedArticles = (article) => {
  if (!article || !article.relatedTopics) {
    return [];
  }

  return article.relatedTopics
    .map(topicId => documentationArticles.find(a => a.id === topicId))
    .filter(Boolean);
};

// Get articles by category
export const getArticlesByCategory = (categoryId) => {
  return documentationArticles.filter(article => article.category === categoryId);
};
