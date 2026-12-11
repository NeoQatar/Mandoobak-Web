# Existing NAD AuditX Firestore ERD

**Source:** `firestore-schema.json`, TypeScript models/write paths, and checked-in Firestore rules.  
**Database queried:** No. This is a source-derived ERD; no records or client data were accessed.

## Reading this model

Firestore document IDs are shown as conceptual `id` keys. They are not necessarily stored as fields. Relationships between root documents are generally document-ID conventions rather than Firestore-enforced foreign keys; dashed lines indicate these non-identifying/reference relationships. Nested Firestore subcollections are shown as solid parent-child relationships. Embedded maps and arrays are called out in the attribute comments and are not separate Firestore collections.

## CRM and audit engagement model

```mermaid
erDiagram
    CRM_USER {
        string uid PK
        string type
        string status
    }
    CRM_ACCESS {
        string userId PK
        string roleId
    }
    CRM_ROLE {
        string id PK
        string name
        string permissions
    }
    CRM_CLIENT {
        string id PK
        string code
        string legalName
        string status
        json contacts
        json kycDocuments
    }
    CRM_TEAM {
        string id PK
        string name
        string teamManagerName
        string members
    }
    CRM_PERSON {
        string id PK
        string teamId
        string name
        string email
        int capacity
    }
    CRM_TEMPLATE {
        string id PK
        string name
        string category
        string framework
        string procedureChecklist
    }
    CRM_ENGAGEMENT {
        string id PK
        string clientId
        string teamId
        string status
        int financialYear
        date periodStart
        date periodEnd
        json teamMembers
        json procedurePlan
        json documents
    }
    CRM_WORK_LIST {
        string section PK
        string engagementId
        json items
        json states
    }
    CRM_EVENT {
        string id PK
        string engagementId
        string uid
        datetime at
        string action
    }
    CRM_EVIDENCE_PART {
        string partId PK
        string engagementId
        string fileId
        int index
        bytes data
    }
    CRM_KYC_FILE_PART {
        string partId PK
        string clientId
        string attachmentId
        bytes bytes
    }
    CRM_SEQUENCE {
        string id PK
        string prefix
        int counter
        string resetPolicy
    }
    CRM_ACTIVITY {
        string id PK
        string entityType
        string entityId
        string actorUid
        datetime createdAt
    }
    CRM_SETTING {
        string id PK
        json settingData
    }

    CRM_USER ||..o| CRM_ACCESS : "has assignment"
    CRM_ROLE ||..o{ CRM_ACCESS : "assigned role"
    CRM_TEAM ||..o{ CRM_PERSON : "groups"
    CRM_CLIENT ||..o{ CRM_ENGAGEMENT : "clientId reference"
    CRM_TEAM ||..o{ CRM_ENGAGEMENT : "teamId reference"
    CRM_TEMPLATE ||..o{ CRM_ENGAGEMENT : "template selection"
    CRM_ENGAGEMENT ||--o{ CRM_WORK_LIST : "contains section documents"
    CRM_ENGAGEMENT ||--o{ CRM_EVENT : "contains history"
    CRM_ENGAGEMENT ||--o{ CRM_EVIDENCE_PART : "contains evidence chunks"
    CRM_CLIENT ||--o{ CRM_KYC_FILE_PART : "contains KYC chunks"
    CRM_USER ||..o{ CRM_ACTIVITY : "acts in audit trail"
```

`CRM_WORK_LIST.items` and `states` are maps inside one work-list document per section; individual tasks/procedures are not separate Firestore documents in the current model. `CRM_SEQUENCE` and `CRM_SETTING` are shown as standalone configuration entities. `CRM_DemoTaskHistory`, `CRM_Templates`, and `CRM_KYCTemplates` are additional collections; task history is synthetic reporting data, not live work state.

## ERP and accounting model

```mermaid
erDiagram
    ERP_ACCOUNT {
        string id PK
        string code
        string name
        string type
        string parentId
        bool active
    }
    ERP_BANK_ACCOUNT {
        string id PK
        string name
        string kind
        string accountId
        string accountCode
        decimal openingBalance
    }
    ERP_CUSTOMER {
        string id PK
        string displayName
        string status
    }
    CRM_CLIENT {
        string id PK
        string code
        string legalName
        string status
    }
    ERP_TRANSACTION {
        string id PK
        string number
        string moduleSlug
        string contact
        string customerId
        date date
        decimal amount
        decimal paidAmount
        string status
        string journalId
        json items
        json allocations
    }
    ERP_JOURNAL {
        string id PK
        string journalNumber
        date date
        string sourceType
        string sourceId
        string status
        json lines
    }
    ERP_JOURNAL_LINE {
        string accountId
        decimal debit
        decimal credit
        string memo
    }
    ERP_SEQUENCE {
        string id PK
        int counter
        string counterPeriod
    }
    ERP_PERIOD_LOCK {
        string id PK
        date periodStart
        date periodEnd
        bool active
    }
    ERP_TRANSACTION_RULE {
        string id PK
        string name
        string accountCode
        bool active
    }
    ERP_BANKING_PREFERENCE {
        string id PK
        string accountCode
        bool active
    }

    ERP_ACCOUNT ||..o{ ERP_ACCOUNT : "parent-child account reference"
    ERP_ACCOUNT ||..o{ ERP_BANK_ACCOUNT : "accountId reference"
    ERP_ACCOUNT ||..o{ ERP_JOURNAL_LINE : "accountId in embedded lines"
    ERP_JOURNAL ||--|{ ERP_JOURNAL_LINE : "contains embedded lines"
    ERP_TRANSACTION ||..o| ERP_JOURNAL : "journalId reference"
    ERP_TRANSACTION ||..o{ ERP_JOURNAL : "sourceId reference"
    ERP_BANK_ACCOUNT ||..o{ ERP_JOURNAL : "opening-balance sourceId reference"
    ERP_CUSTOMER ||..o{ ERP_TRANSACTION : "customerId may reference"
    CRM_CLIENT ||..o{ ERP_TRANSACTION : "customerId may reference"
```

`ERP_TRANSACTION` is polymorphic: estimates, invoices, receipts, bills, expenses, vendor credits, payments, and recurring templates share a collection. Customer references can point to either `ERP_Customers` or `CRM_Clients` depending on the flow. `ERP_JOURNAL.sourceId` is also polymorphic: transaction postings reference an ERP transaction, while bank opening-balance postings reference a bank account; `sourceType` is needed to interpret it. `ERP_JOURNAL.lines` is an embedded array; `ERP_JOURNAL_LINE` is a conceptual entity for the array shape, not a separate collection. `ERP_Sequences`, `ERP_PeriodLocks`, `ERP_TransactionRules`, and `ERP_BankingPreferences` are standalone collections.

## Legacy service, billing, and content model

```mermaid
erDiagram
    LEGACY_USER {
        string id PK
        string type
        string name
        string email
    }
    SERVICE {
        string id PK
        string vendorId
        string departmentId
        string categoryId
        string subCategoryId
    }
    SERVICE_DETAIL {
        string id PK
        string serviceId
        string serviceTitle
        string description
        string videoUrl
    }
    FORM {
        string id PK
        string serviceId
        string name
        json elements
    }
    FORM_RESPONSE {
        string id PK
        string formId
        datetime submittedAt
        json data
    }
    DEPARTMENT {
        string id PK
        string name
    }
    CATEGORY {
        string id PK
        string name
        string departmentId
    }
    SUB_CATEGORY {
        string id PK
        string name
        string categoryId
    }
    LEGACY_ORDER {
        string id PK
        string serviceId
        string invoiceId
        string vendorId
        string status
    }
    LEGACY_INVOICE {
        string id PK
        string orderId
        string invoiceNumber
        decimal amount
        string status
    }
    VENDOR_PAYMENT {
        string id PK
        string vendorId
        decimal amount
        string status
        json orderIds
    }

    LEGACY_USER ||..o{ SERVICE : "vendorId may reference"
    DEPARTMENT ||..o{ SERVICE : "departmentId reference"
    CATEGORY ||..o{ SERVICE : "categoryId reference"
    SUB_CATEGORY ||..o{ SERVICE : "subCategoryId reference"
    SERVICE ||--o{ SERVICE_DETAIL : "has details subcollection"
    SERVICE ||--o{ FORM : "has requirements subcollection"
    FORM ||--o{ FORM_RESPONSE : "has responses subcollection"
    LEGACY_ORDER ||..o{ LEGACY_INVOICE : "orderId reference"
    LEGACY_INVOICE ||..o{ LEGACY_ORDER : "invoiceId reference"
    LEGACY_USER ||..o{ VENDOR_PAYMENT : "vendorId reference"
```

Legacy content collections also include `news`, `banner`, `sliders`, and application `settings`; the current source does not establish stable relational links for every content record. Legacy invoices and orders have bidirectional-looking ID fields; these are references, not enforced foreign keys.

## Source notes

- Detailed collection/field inventory: `firestore-schema.json`.
- Security rules: `firestore.rules`; configured composite indexes: none in `firestore.indexes.json`.
- This ERD is a reverse-engineered view of the repository. It does not prove production data matches the inferred shapes.
- FigJam board: [NAD AuditX Existing ERD](https://www.figma.com/board/GPCXunTgm0kYMBH7krszr5).
