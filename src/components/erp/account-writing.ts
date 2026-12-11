import type { ERPAccount, ERPAccountType } from '@/lib/erp-ledger';

const examples: Record<ERPAccountType, Record<string, string>> = {
  Asset: {
    'Office Equipment': 'Tracks the cost of office equipment owned by the business.',
    'Prepaid Expenses': 'Tracks payments for goods or services to be received in future periods.',
    'Security Deposits': 'Tracks refundable deposits paid to landlords and other providers.',
    'Inventory': 'Tracks the cost of goods held for sale.',
  },
  Liability: {
    'Accrued Expenses': 'Tracks expenses incurred before an invoice is received or payment is made.',
    'Employee Reimbursements Payable': 'Tracks approved employee reimbursements awaiting payment.',
    'Loan Payable': 'Tracks outstanding principal on business borrowings.',
    'Customer Deposits': 'Tracks customer deposits held until they are applied or refunded.',
  },
  Equity: {
    'Owner Contributions': 'Tracks amounts invested in the business by its owners.',
    'Owner Drawings': 'Tracks amounts withdrawn by owners for personal use.',
    'Retained Earnings': 'Tracks accumulated earnings retained in the business.',
  },
  Income: {
    'Consulting Revenue': 'Tracks fees earned from consulting services.',
    'Training Revenue': 'Tracks fees earned from training courses and workshops.',
    'Interest Income': 'Tracks interest earned on deposits and other eligible balances.',
  },
  Expense: {
    'Government Charges': 'Tracks government fees for business registrations, permits, and renewals.',
    'Commercial Registration Renewal': 'Tracks fees paid to renew the company’s commercial registration.',
    'Commercial Permit Renewal': 'Tracks fees paid to renew the company’s commercial permit.',
    'QID Renewal': 'Tracks fees for renewing employee Qatar ID cards.',
    'Employee Accommodation': 'Tracks the cost of housing provided to employees.',
    'Utilities': 'Tracks charges for utilities such as water and electricity.',
    'Office Supplies': 'Tracks spending on supplies used in day-to-day office operations.',
  },
};

function normalise(text: string) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function accountNameSuggestions(input: string, type: ERPAccountType, accounts: ERPAccount[]) {
  const query = normalise(input);
  if (query.length < 2) return [];
  const existing = new Set(accounts.map((account) => normalise(account.name)));
  return Object.keys(examples[type])
    .filter((name) => {
      const candidate = normalise(name);
      return candidate !== query && !existing.has(candidate)
        && query.split(' ').every((token) => candidate.split(' ').some((word) => word.startsWith(token)));
    })
    .sort((a, b) => Number(normalise(b).startsWith(query)) - Number(normalise(a).startsWith(query)))
    .slice(0, 4);
}

export function accountDescriptionSuggestion(name: string, type: ERPAccountType) {
  const match = Object.entries(examples[type]).find(([example]) => normalise(example) === normalise(name));
  return match?.[1];
}

export function writingHint(text: string, sentence: boolean) {
  if (!text.trim()) return undefined;
  const repeat = text.replace(/\b(the|a|an|and|for|of|to|in|on|with) +\1\b/gi, '$1');
  if (repeat !== text) return { label: 'Remove repeated words', replacement: repeat };

  const spaces = text.replace(/ {2,}/g, ' ');
  if (spaces !== text) return { label: 'Remove extra spaces', replacement: spaces };

  if (!sentence) return undefined;
  const article = text
    .replace(/\ba(?= +(?:account|asset|expense|invoice|opening balance)\b)/gi, (word) => word === 'A' ? 'An' : 'an')
    .replace(/\ban(?= +(?:bank|bill|customer|fee|payment|vendor)\b)/gi, (word) => word[0] === 'A' ? 'A' : 'a');
  if (article !== text) return { label: 'Fix the article', replacement: article };

  const punctuation = text.replace(/ +([,.;!?])(?=\s|$)/g, '$1');
  if (punctuation !== text) return { label: 'Remove spaces before punctuation', replacement: punctuation };

  const capital = text.replace(/^\s*[a-z]/, (start) => start.toUpperCase());
  if (capital !== text) return { label: 'Capitalise the first word', replacement: capital };

  return undefined;
}
