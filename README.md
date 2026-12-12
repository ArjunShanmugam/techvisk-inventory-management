# Techvisk Inventory Management

Full-stack inventory management application built with **Angular**, **NestJS**, and **PostgreSQL**, following [ARCHITECTURE.md](./ARCHITECTURE.md).

## Architecture & Repository Structure

- `ARCHITECTURE.md` — System specification, PostgreSQL DDL, REST API contracts, and Bento-Grid UI layout
- `docker-compose.yml` — PostgreSQL 16 service (`techvisk-inventory-db`) mounting `backend/src/database/init.sql`
- `backend/` — NestJS REST API (`http://localhost:3000/api`)
  - `src/database/` — PostgreSQL connection pool, transaction helper, and `init.sql` schema
  - `src/common/` — Global exception filter and PostgreSQL error code mapper (`23505`, `23503`, `23514`, `22P02`)
  - `src/dashboard/` — `GET /api/dashboard/summary`
  - `src/categories/` — `GET`, `POST`, `DELETE /api/categories`
  - `src/products/` — `GET`, `POST`, `PATCH`, `DELETE /api/products`
  - `src/stock/` — `POST /api/stock/adjust` (ACID `SELECT ... FOR UPDATE` + immutable ledger insert) and `GET /api/stock/movements`
- `frontend/` — Angular SPA (`http://localhost:4200`)
  - Bento-Grid Dashboard (`/`), Products view (`/products`), Category-wise Products view (`/categories`), and Stock Movement Ledger (`/stock-logs`)

## Local Setup & Running

### 1. Start PostgreSQL
```powershell
docker compose up -d
```

### 2. Start the NestJS Backend (`http://localhost:3000/api`)
```powershell
cd backend
npm install
npm run build
npm run start:dev
```

### 3. Start the Angular Frontend (`http://localhost:4200`)
```powershell
cd frontend
npm install
npm start
```

## Verification

- **Backend unit tests:**
  ```powershell
  cd backend
  npm test
  ```
- **Frontend production build:**
  ```powershell
  cd frontend
  npm run build
  ```
