# Architecture & Build Specification: Techvisk Inventory Management Application (Day 1)

> **Purpose of this Document:** This file defines the exact functional scope, database schema, backend REST API contracts, simplified bento-grid UI layout, and non-negotiable engineering constraints for the Day 1 Inventory Management Application. Use this specification directly in Antigravity IDE to scaffold and build the working skeleton without over-engineering or inventing out-of-scope features.

---

## 1. System Overview & Tech Stack

This application is a monolithic, stateless-API client-server web application built for end-to-end clarity and strong engineering fundamentals.

* **Frontend (`localhost:4200`):** Angular (Single-Page Application using a simplified Bento-Grid UI)
* **Backend (`localhost:3000`):** NestJS (REST API, Node.js)
* **Database (`localhost:5432`):** PostgreSQL (Relational Database with ACID transactions)
* **Data Access Layer:** TypeORM (or explicit SQL queries via `QueryRunner`) with transparent transaction control
* **IDE / Environment:** Antigravity IDE (local development, private Techvisk GitHub org repository only)

### Monorepo & Frontend Component Tree

```text
inventory-app/
├── ARCHITECTURE.md                     # This specification, wireframe & request flow
├── backend/                            # NestJS REST API (port 3000)
│   └── src/
│       ├── common/                     # Global exception filter, typed result/error helpers
│       ├── database/                   # PostgreSQL connection & init SQL DDL
│       ├── dashboard/                  # SummaryModule (Plain SQL COUNT KPIs)
│       ├── categories/                 # CategoriesModule (Controller, Service, Entity, DTOs)
│       ├── products/                   # ProductsModule (Controller, Service, Entity, DTOs)
│       └── stock/                      # StockModule (Controller, Service, Entity, DTOs)
└── frontend/                           # Angular SPA (port 4200)
    └── src/app/
        ├── core/
        │   ├── services/               # ApiService (Categories, Products, Stock, Summary)
        │   └── interceptors/           # Centralized HTTP error banner handler
        ├── layout/
        │   ├── nav-rail/               # Fixed 72px left rail (Brand badge, route pills, footer icons)
        │   └── top-header/             # Fixed 64px top bar (Title, global product search, badge)
        └── features/
            ├── dashboard/              # Main asymmetric 2-column Bento Grid container
            │   ├── kpi-row/            # 3 high-contrast plain-number KPI cards
            │   ├── inventory-table/    # Primary borderless product table + inline +/- stock controls
            │   └── category-sidebar/   # Right column Category Manager card + "+ Add Product" CTA
            ├── product-modal/          # Create / Edit Product modal form
            └── stock-logs/             # Read-only append-only ledger view (/stock-logs route)
```

---

## 2. Strict Scope Boundaries (Do Not Invent Extra Features)

### In Scope (What the User CAN Do)
1. **Dashboard Overview (Plain SQL Counts):** View `Total Products`, `Total Categories`, and `Low Stock Alerts` (`current_stock <= 5`) as plain numbers—zero charts or sparklines.
2. **Category Management:** Create and list product categories inline via the right-column Category Manager card (plus delete unused categories).
3. **Product CRUD & Search:** Create (via `+ Add Product` modal), Read (paginated + filterable via top search bar), Update, and Delete products linked to a category.
4. **Stock Adjustment & Ledger:** Add received stock (`+delta`) or deduct damaged/sold stock (`-delta`) inline or with a reason, persisted as an append-only ledger entry in `stock_movements` and viewable in `Stock Logs`.
5. **Validation & Error Feedback:** Receive immediate, clear banner error messages when submitting invalid inputs or violating business/database rules.

### Explicitly Out of Scope (Do NOT Build)
* **No Charts, Graphs, Sparklines, or Analytics Widgets:** Do not add Chart.js, D3, ApexCharts, SVG trend lines, date-range pickers, or mock analytics.
* **No Auth/Multi-User Flows:** No login screens, JWTs, or role-based access control (the top-right user profile badge is a static visual placeholder only).
* **No Billing/ERP Bloat:** No cashier checkout, invoicing, supplier purchase orders, multi-warehouse transfers, batch/expiry tracking, barcode scanning, file uploads, or CSV imports.

---

## 3. Non-Negotiable Engineering & Techvisk Constraints

1. **Database as the Last Line of Defense:**
   * All domain rules expressible in SQL **must** be enforced at the PostgreSQL schema level using `NOT NULL`, `UNIQUE`, `PRIMARY KEY`, `FOREIGN KEY`, and `CHECK` constraints.
2. **Conservation of Stock (Append-Only Ledger):**
   * Stock quantities are **never** overwritten blindly.
   * Every stock change appends an immutable record to `stock_movements` (`delta != 0` + `reason`).
   * `products.current_stock` represents the exact conserved sum of all its `stock_movements` and is updated atomically inside the same database transaction as the ledger insert.
3. **No Silent Failures:**
   * No empty `catch` blocks anywhere in the codebase.
   * Expected business/validation failures return structured, typed HTTP responses (`400`, `404`, `409`, `422`).
   * Unexpected infrastructure/database failures must throw and be caught by a global exception filter returning `500 Internal Server Error` with server-side logging.
4. **Explainability & Simplicity:**
   * Keep SQL queries and transaction boundaries explicit and readable so every single line of code can be explained independently from the shop owner's perspective first.

---

## 4. Database Design (PostgreSQL DDL)

```sql
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    category_id INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_products_category
        FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE RESTRICT
);

CREATE TABLE stock_movements (
    id SERIAL PRIMARY KEY,
    product_id INTEGER NOT NULL,
    delta INTEGER NOT NULL CHECK (delta <> 0),
    reason VARCHAR(255) NOT NULL CHECK (LENGTH(TRIM(reason)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_stock_movements_product
        FOREIGN KEY (product_id)
        REFERENCES products(id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_products_category_id ON products(category_id);
CREATE INDEX idx_stock_movements_product_id ON stock_movements(product_id);
```

### Schema Invariants Summary
* `categories.name` is `UNIQUE` and `NOT NULL` (prevents duplicate categories).
* `products.sku` is `UNIQUE` and `NOT NULL` (prevents duplicate item codes).
* `products.category_id` uses `ON DELETE RESTRICT` (prevents deleting a category that still has products).
* `products.unit_price >= 0` and `products.current_stock >= 0` enforced via `CHECK` constraints.
* `stock_movements.delta <> 0` prevents zero-value dummy ledger entries; `ON DELETE RESTRICT` prevents deleting a product that has historical stock movements.

---

## 5. Simplified Bento-Grid UI Specification & Wireframe

### 5.1 Visual Design Tokens
* **Canvas Background:** `#F6F6F6` (Light gray)
* **Card Surfaces:**
  * Primary White Card: `#FFFFFF`
  * Charcoal Dark Card / Primary CTA: `#1E1E1E` (White text `#FFFFFF`)
  * Vibrant Orange Accent Card / Brand Badge: `#FF4D15` (White text `#FFFFFF`)
* **Card Geometry:** `20px` border radius across all bento cards, `16px–20px` grid gap, clean borderless tables with subtle row dividers (`#EFEFEF`).

### 5.2 Spatial Layout Wireframe

```text
+-------+---------------------------------------------------------------------------+
| [TV]  |  Techvisk Inventory                        [ Search products... ]  (AS)   |  <- Top Header (~64px)
+-------+---------------------------------------------------------------------------+
|       |                                                   |                       |
|  (D)  |  +---------------+ +---------------+ +----------+ | +-------------------+ |
|  [P]  |  | Total         | | Total         | | Low Stock| | | Category Manager  | |
|  [C]  |  | Products      | | Categories    | | Alerts   | | |                   | |
|  [S]  |  |      42       | |       6       | |     3    | | | [Name] [+]        | |
|       |  |   (#1E1E1E)   | |   (#FF4D15)   | | (#FFFFFF)| | | - Beverages       | |
|       |  +---------------+ +---------------+ +----------+ | | - Electronics     | |
|       |                                                   | | - Groceries       | |
|       |  +----------------------------------------------+ | |                   | |
|       |  | Primary Inventory Table (#FFFFFF)            | | +-------------------+ |
|       |  | Item Name | Category | Stock | Price | Act.  | |                       |
|       |  | Rice 5kg  | Grocery  | [-] 18 [+] | 450 | E D| | +-------------------+ |
|  (?)  |  | USB Cable | Electr.  | [-]  4 [+] | 199 | E D| | |  + Add Product    | |
|  (*)  |  |           |          |            |     |    | | |  (Pill #1E1E1E)   | |
+-------+--+----------------------------------------------+-+ +-------------------+ |
  72px                     ~72% Left Column                     ~28% Right Sidebar
```

### 5.3 UI Zone Specifications
1. **Left Navigation Rail (`72px` fixed width):**
   * **Top:** Rounded-square orange badge (`#FF4D15`) with `TV` / `Techvisk` mark.
   * **Middle:** Vertical icon navigation pill for core routes:
     * `Dashboard` (default main bento view; active state highlighted in `#1E1E1E` circle)
     * `Products` (focuses/expands product list)
     * `Categories` (focuses category management)
     * `Stock Logs` (displays append-only `stock_movements` history table)
   * **Bottom:** Utility icons pinned to the footer (`Help` modal/tooltip showing keyboard/usage tips, `Settings` showing low-stock threshold info `<= 5`).
2. **Top Header Bar (`64px` fixed height):**
   * **Left:** Page title (`Techvisk Inventory`).
   * **Right:** Global product search input (debounced query sent to `GET /api/products?search=...`) and static user profile badge (`AS`).
3. **Main Bento Grid (`~72%` Left Column / `~28%` Right Sidebar):**
   * **Left Column — Row 1 (3 High-Contrast KPI Cards, Plain Numbers Only):**
     1. `Total Products` (`#1E1E1E` charcoal card)
     2. `Total Categories` (`#FF4D15` orange card)
     3. `Low Stock Alerts` (`#FFFFFF` white card; items where `current_stock <= 5`)
   * **Left Column — Row 2 (Primary Inventory Table Card, `#FFFFFF`):**
     * Borderless clean table with columns: `Item Name` (plus SKU subtext), `Category`, `Stock` (with quick inline `-` and `+` adjustment buttons + optional reason prompt/popover), `Price`, and `Actions` (`Edit`, `Delete`).
     * Simple `Previous` / `Next` pagination controls at the card footer.
   * **Right Sidebar Column:**
     * **Top Card — Category Manager (`#FFFFFF`):** Compact inline input (`Category Name` + Add button) and scrollable list of existing categories (with delete button that surfaces `409 Conflict` if products exist).
     * **Bottom Primary CTA:** Full-width dark pill button (`#1E1E1E`, `border-radius: 9999px`) labeled **`+ Add Product`** that opens the Create/Edit Product modal.

---

## 6. UI-to-API-to-PostgreSQL Data Flow Mapping

Every UI zone maps directly to an explicit REST endpoint and PostgreSQL query—no hidden magic:

| UI Zone | User Action / Load Trigger | NestJS Endpoint | PostgreSQL Query / Transaction |
| :--- | :--- | :--- | :--- |
| **KPI Card 1:** `Total Products` | Initial load & after Product Create/Delete | `GET /api/dashboard/summary` | `SELECT COUNT(*)::int AS total_products FROM products;` |
| **KPI Card 2:** `Total Categories` | Initial load & after Category Create/Delete | `GET /api/dashboard/summary` | `SELECT COUNT(*)::int AS total_categories FROM categories;` |
| **KPI Card 3:** `Low Stock Alerts` | Initial load & after Stock Adjustment | `GET /api/dashboard/summary` | `SELECT COUNT(*)::int AS low_stock_count FROM products WHERE current_stock <= 5;` |
| **Top Search Bar & Inventory Table** | Page load, typing in search bar, or pagination click | `GET /api/products?search=&limit=20&offset=0` | `SELECT p.*, c.name AS category_name FROM products p JOIN categories c ON p.category_id = c.id WHERE ($1 = '' OR p.name ILIKE '%'||$1||'%' OR p.sku ILIKE '%'||$1||'%') ORDER BY p.id DESC LIMIT $2 OFFSET $3;` |
| **Inline `+` / `-` Stock Buttons** | Clicking `+` (default reason `"RESTOCK"`) or `-` (default reason `"ADJUSTMENT"`) on a table row | `POST /api/stock/adjust` | **ACID Transaction:** `SELECT current_stock FROM products WHERE id = $1 FOR UPDATE` $\rightarrow$ guard `current_stock + delta >= 0` $\rightarrow$ `INSERT INTO stock_movements` $\rightarrow$ `UPDATE products SET current_stock` $\rightarrow$ `COMMIT`. |
| **Category Manager Card** | Viewing categories or submitting inline category form | `GET /api/categories`<br>`POST /api/categories`<br>`DELETE /api/categories/:id` | `SELECT * FROM categories ORDER BY name ASC;`<br>`INSERT INTO categories (name) VALUES ($1);`<br>`DELETE FROM categories WHERE id = $1;` (enforces `ON DELETE RESTRICT`). |
| **`+ Add Product` CTA & Edit Modal** | Submitting product creation or edit modal | `POST /api/products`<br>`PATCH /api/products/:id` | **Create (if `initialStock > 0`):** `BEGIN` $\rightarrow$ `INSERT INTO products` $\rightarrow$ `INSERT INTO stock_movements (delta = initialStock, reason = 'INITIAL_STOCK')` $\rightarrow$ `COMMIT`. |
| **Stock Logs Nav Route** | Clicking `Stock Logs` icon on left nav rail | `GET /api/stock/movements?limit=50` | `SELECT sm.*, p.name AS product_name, p.sku FROM stock_movements sm JOIN products p ON sm.product_id = p.id ORDER BY sm.created_at DESC LIMIT $1;` |

---

## 7. REST API Contract Summary (NestJS)

All endpoints are prefixed with `/api`. Global `ValidationPipe` enabled with `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`.

* `GET /api/dashboard/summary` $\rightarrow$ `200 OK`: `{ totalProducts: number, totalCategories: number, lowStockAlerts: number }`
* `GET /api/categories` $\rightarrow$ `200 OK`
* `POST /api/categories` $\rightarrow$ `201 Created` | `400 Bad Request` | `409 Conflict` (duplicate name)
* `DELETE /api/categories/:id` $\rightarrow$ `200 OK` | `404 Not Found` | `409 Conflict` (FK `23503` if category has products)
* `GET /api/products?search=&limit=20&offset=0` $\rightarrow$ `200 OK`: `{ items: Product[], total: number }`
* `POST /api/products` $\rightarrow$ `201 Created` | `400 Bad Request` | `404 Not Found` (invalid `categoryId`) | `409 Conflict` (duplicate `sku`)
* `PATCH /api/products/:id` $\rightarrow$ `200 OK` | `400 Bad Request` | `404 Not Found` | `409 Conflict` (duplicate `sku`)
* `DELETE /api/products/:id` $\rightarrow$ `200 OK` | `404 Not Found` | `409 Conflict` (FK `23503` if product has stock history)
* `POST /api/stock/adjust` $\rightarrow$ `201 Created` | `400 Bad Request` | `404 Not Found` | `422 Unprocessable Entity` (`"Insufficient stock: cannot deduct more than available"`)
* `GET /api/stock/movements?limit=50` $\rightarrow$ `200 OK`

---

## 8. End-to-End Request Flow Diagram

```text
+-----------------------------------------------------------------------------------+
| 1. BROWSER (Angular Bento UI @ http://localhost:4200)                             |
|    User clicks inline [-] button on "Rice 5kg" -> StockService.adjustStock(-1)    |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          | HTTP POST /api/stock/adjust
                                          | Payload: {"productId": 1, "delta": -1, "reason": "ADJUSTMENT"}
                                          v
+-----------------------------------------------------------------------------------+
| 2. BACKEND GATEWAY (NestJS @ http://localhost:3000)                               |
|    a. Global ValidationPipe: Verifies types & rules (delta != 0, reason !empty)   |
|    b. StockController -> StockService.adjustStock()                               |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          | Explicit ACID Transaction (QueryRunner)
                                          v
+-----------------------------------------------------------------------------------+
| 3. DATABASE LAYER (PostgreSQL @ localhost:5432)                                   |
|    BEGIN;                                                                         |
|      1. SELECT current_stock FROM products WHERE id = 1 FOR UPDATE; (Row Lock)    |
|      2. Guard Check: (current_stock + (-1)) >= 0 ? If false -> ROLLBACK (422)     |
|      3. INSERT INTO stock_movements (product_id, delta, reason) VALUES (...);     |
|      4. UPDATE products SET current_stock = current_stock - 1 WHERE id = 1;       |
|    COMMIT; (Durably written to disk; CHECK current_stock >= 0 verified)           |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          | HTTP 201 Created (Updated Product + Movement)
                                          v
+-----------------------------------------------------------------------------------+
| 4. UI SYNC                                                                        |
|    Angular updates table row stock count & refreshes KPI summary cards            |
+-----------------------------------------------------------------------------------+
```