# StockPilot – Inventory Management System

A full-stack Inventory Management System developed during the industrial internship at **Pooja Infotech**.

StockPilot helps businesses manage products, categories, warehouses, suppliers, customers, purchases, sales, stock movements, payments, invoices and inventory reports through a centralized web application.

---

## 1. Project Information

| Detail | Information |
|---|---|
| Project Name | StockPilot – Inventory Management System |
| Internship Organization | Pooja Infotech |
| University | GSFC University, Vadodara |
| Programme | B.Tech – Computer Science and Engineering |
| Project Type | Full-Stack Web Application |
| Frontend | React.js with Vite |
| Backend | Node.js with Express.js |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Database Security | Row Level Security (RLS) |
| Programming Languages | JavaScript, SQL |
| Version Control | Git and GitHub |

## 2. Main Features

### Inventory Management
- Add, view, update and manage products.
- Manage product categories.
- Manage warehouses and their locations.
- Record stock movements and adjustments.
- View current stock quantities.
- Monitor low-stock and out-of-stock products.
- Export inventory reports to CSV.
- Maintain an audit log of important changes.

### Purchase Management
- Manage supplier information.
- Create and manage purchase orders.
- Record received goods.
- Increase inventory through stock receiving.
- Monitor restocking requirements and low-stock alerts.
- Generate purchasing reports.

### Sales and Billing Management
- Manage customer information.
- Create and manage sales orders.
- Deduct stock when sales are processed.
- Record customer payments.
- Generate invoices and sales reports.

### User Authentication and Role-Based Access
The application supports role-based access for:
- Admin
- Manager
- Warehouse
- Sales
- Accountant
- Viewer

Access to application features is controlled according to user permissions, with database-level security supported through Supabase RLS.

## 3. Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend user interface |
| Vite | Frontend development and build tool |
| Node.js | Backend runtime |
| Express.js | Backend API framework |
| Supabase | Backend database and authentication services |
| PostgreSQL | Relational database |
| SQL | Database queries, policies and functions |
| CSS | Application styling |
| Git and GitHub | Version control and collaboration |

## 4. Project Folder Structure

```text
StockPilot-Inventory-Management/
│
├── client/
│   ├── public/
│   ├── src/
│   ├── package.json
│   └── .env
│
├── server/
│   ├── src/
│   ├── package.json
│   └── .env
│
├── supabase/
│   └── migrations/
│
├── README.md
└── .gitignore
```

*The exact folders and files may vary slightly depending on the final project version.*

## 5. Software Requirements

Install the following software before running the project:

1. **Node.js and npm** – https://nodejs.org/
2. **Visual Studio Code** – https://code.visualstudio.com/
3. **Web Browser** – Google Chrome or another modern browser.
4. **Supabase Account** – https://supabase.com/

Check whether Node.js and npm are installed:

```bash
node -v
npm -v
```

## 6. Download the Project

### Option 1: Download from GitHub

1. Open the project repository:

   https://github.com/nachiketpatel31/inventory-management-system

2. Click the green **Code** button.
3. Select **Download ZIP**.
4. Extract the downloaded ZIP file.
5. Open the extracted project folder in Visual Studio Code.

### Option 2: Clone Using Git

Open a terminal and execute:

```bash
git clone https://github.com/nachiketpatel31/inventory-management-system.git
```

Then open the downloaded folder in VS Code.

## 7. Supabase Database Setup

StockPilot uses Supabase as its database and authentication platform.

Supabase provides:
- PostgreSQL database.
- User authentication.
- Database management.
- Row Level Security policies.
- Database views, functions and other SQL features.

### Step 1: Create a Supabase Project

1. Visit https://supabase.com/dashboard
2. Sign in or create an account.
3. Click **New Project**.
4. Enter a project name.
5. Set a database password.
6. Select a suitable region.
7. Create the project and wait for initialization.

### Step 2: Configure Database Migrations

The project's `supabase/migrations/` folder contains SQL migration files.

To apply the migrations through the Supabase Dashboard:

1. Open your Supabase project.
2. Navigate to **SQL Editor**.
3. Click **New Query**.
4. Open the required SQL migration file from the project.
5. Copy its contents into the SQL Editor.
6. Click **Run**.
7. Repeat for the remaining migrations in their required dependency order.

Check the existing database tables through **Table Editor** after applying the migrations.

**Important:** Apply each migration only once to a fresh database, in the correct order. Do not run schema migrations against a database that already contains the same objects without checking for conflicts.

### Step 3: Configure Authentication and User Roles

1. Open **Authentication** in Supabase.
2. Configure the authentication settings required by the application.
3. Create or register the required test users.
4. Assign their appropriate roles through the application's authorized role-management process or the database.

The application uses Supabase authentication and profile-based role information to control access.

## 8. Environment Configuration

The application requires environment variables to connect the frontend and backend to Supabase.

### Frontend Environment File

Create or configure:

`client/.env`

```env
VITE_SUPABASE_URL=YOUR_SUPABASE_PROJECT_URL
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Get these values from the Supabase project's **Connect** dialog or **Project Settings → API Keys**.

### Backend Environment File

Configure:

`server/.env`

Use the exact variable names required by the backend configuration files in the project.

Add the Supabase project URL and the server-side key required by the application.

**Important:**
- Never place a Supabase secret/service-role key in the frontend.
- Never expose secret keys in public repositories.
- Do not share personal database credentials with unauthorized users.
- Use a separate demo Supabase project when providing the application to another organization.

## 9. Install Dependencies

Open the project in Visual Studio Code.

### Backend Installation

Open a terminal:

```bash
cd server
npm install
```

### Frontend Installation

Open another terminal:

```bash
cd client
npm install
```

Wait until the required packages are installed.

## 10. Run the Application

The frontend and backend must run in separate terminals.

### Terminal 1 – Start Backend

```bash
cd server
npm run dev
```

The backend development server runs on port **5000**, according to the project configuration.

### Terminal 2 – Start Frontend

```bash
cd client
npm run dev
```

Vite will display the local frontend URL in the terminal. Usually:

http://localhost:5173

Open that URL in your web browser.

## 11. Application Workflow

The main business workflow of StockPilot is:

1. Configure products, categories and warehouses.
2. Add supplier information.
3. Create a purchase order.
4. Receive purchased goods.
5. Update stock through stock movement records.
6. Add customer information.
7. Create a sales order.
8. Record the sale and deduct stock.
9. Record customer payments.
10. Generate invoices.
11. Review inventory, purchase and sales reports.

Stock quantities are derived from stock movement records rather than being maintained by directly overwriting the stock balance.

## 12. Troubleshooting

| Problem | Possible Solution |
|---|---|
| `npm is not recognized` | Install Node.js and restart the terminal. |
| `supabaseUrl is required` | Check the Supabase URL environment variable and its configuration. |
| Database connection error | Verify the project URL, API key and network connection. |
| Missing database table | Check whether the required SQL migrations were executed. |
| Port already in use | Stop the other process or configure another available port. |
| Dependencies missing | Run `npm install` in the relevant folder. |
| Login not working | Check Supabase Authentication settings and user configuration. |
| Permission denied | Verify the user's assigned role and database RLS policies. |

## 13. Future Scope

Possible future improvements include:
- Barcode scanning.
- Advanced inventory analytics.
- Automated purchase suggestions.
- Multi-branch inventory management.
- Additional report formats.
- External accounting and business software integrations.

These are possible future enhancements and are not necessarily implemented in the current version.

## 14. GitHub Repository

Project Repository:

https://github.com/nachiketpatel31/inventory-management-system

---

## 15. Project Credits

**Developed as a three-member team during the industrial internship at Pooja Infotech.**

- Member 1 – Inventory Management and Project Integration
- Member 2 – Purchase Management
- Member 3 – Sales and Billing Management

**University:** GSFC University, Vadodara  
**Programme:** B.Tech – Computer Science and Engineering  
**Academic Year:** 2026–2027

---

**StockPilot – Inventory Management System**  
*Organizing Inventory. Simplifying Business Operations.*
