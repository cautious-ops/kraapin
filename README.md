# 🇰🇪 OpenKRA — PIN Checker & Tax Service Area Locator

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyour-org%2Fopenkra-pin-checker)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.1-38bdf8.svg)](https://tailwindcss.com/)

A modern, fast, open-source web application and API tool for **Kenya Revenue Authority (KRA)** PIN verification, ID-to-PIN lookup, Tax Service Area (TSO) station locator, and bulk processing with one-click Excel/CSV export.

Designed for cyber cafes, accountants, HR departments, payroll managers, logistics teams, and Kenyan businesses for streamlined tax compliance.

---

## ✨ Features

- 🔍 **Instant ID → PIN Lookup**: Retrieve KRA PIN by national ID number for Kenyan Residents (`KE`), Non-Kenyan Residents (`NKE`), Non-Resident Aliens (`NKENR`), or Registered Companies (`COMP`).
- ✅ **KRA PIN Verification**: Validate PIN format (e.g. `A012345678Z`), status (Active/Suspended/Dormant), taxpayer name, and active tax obligations (PAYE, VAT, Individual Income Tax, Turnover Tax).
- 📍 **Tax Service Area (TSO) Locator**: Identify assigned KRA Tax Service Office and DTD station by KRA PIN.
- ⚡ **High-Speed Bulk Processor**: Check up to 1,000+ IDs in a single batch with live progress tracking, animated counters, searchable data table, and instant Excel/CSV download (with UTF-8 BOM encoding).
- 🧪 **High-Fidelity Sandbox Mode**: Works out of the box with realistic deterministic Kenyan test data—no KRA developer keys required to start exploring and testing.
- 🌐 **Live KRA API Gateway**: Plug in your official KRA developer portal OAuth keys (`Consumer Key` & `Consumer Secret`) directly in the UI settings or via server environment variables.
- 🌙 **Dark & Light Mode**: Seamless theme switching with persistent local storage.
- 🕒 **Nairobi Live Time**: Displays real-time East Africa Time (`Africa/Nairobi` GMT+3).
- 📊 **Activity History & Metrics**: Tracks session verification history with success rates and exportable logs.
- 🚀 **1-Click Deploy to Vercel**: Zero-config static & serverless deployment with `vercel.json` included.

---

## 🚀 Quickstart

### 1. Clone the repository
```bash
git clone https://github.com/your-username/openkra-pin-checker.git
cd openkra-pin-checker
```

### 2. Install dependencies
```bash
npm install
```

### 3. Run development server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🚢 Deploying to Vercel

You can deploy OpenKRA to Vercel with zero configuration:

1. Push your repository to GitHub.
2. Go to [Vercel Dashboard](https://vercel.com/new).
3. Import your `openkra-pin-checker` repository.
4. Click **Deploy**.

Optionally, add your KRA API credentials under **Project Settings > Environment Variables**:
- `KRA_ID_CONSUMER_KEY`
- `KRA_ID_CONSUMER_SECRET`
- `KRA_PIN_CONSUMER_KEY`
- `KRA_PIN_CONSUMER_SECRET`
- `KRA_OFFICE_CONSUMER_KEY`
- `KRA_OFFICE_CONSUMER_SECRET`

---

## 🛠️ Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Description | Default / Example |
|---|---|---|
| `APP_URL` | Public application URL | `http://localhost:3000` |
| `KRA_ID_CONSUMER_KEY` | KRA Developer ID API Key | Optional (defaults to sandbox) |
| `KRA_ID_CONSUMER_SECRET` | KRA Developer ID API Secret | Optional |
| `KRA_PIN_CONSUMER_KEY` | KRA Developer PIN API Key | Optional |
| `KRA_PIN_CONSUMER_SECRET` | KRA Developer PIN API Secret | Optional |
| `KRA_OFFICE_CONSUMER_KEY` | KRA Station API Key | Optional |
| `KRA_OFFICE_CONSUMER_SECRET` | KRA Station API Secret | Optional |

---

## 📡 API Endpoints

The built-in Express server provides the following proxy endpoints:

- `GET /api/health` — Service health check.
- `POST /api/kra/id-lookup` — Retrieve KRA PIN by ID:
  ```json
  {
    "idNumber": "34567890",
    "taxpayerType": "KE"
  }
  ```
- `POST /api/kra/pin-verify` — Verify KRA PIN status:
  ```json
  {
    "pin": "A012345678Z"
  }
  ```
- `POST /api/kra/station-locator` — Lookup Tax Service Office:
  ```json
  {
    "pin": "A012345678Z"
  }
  ```

---

## 📁 Project Structure

```
├── .env.example          # Environment variables template
├── LICENSE               # MIT License
├── README.md             # Documentation
├── vercel.json           # Vercel deployment configuration
├── package.json          # Node dependencies & build scripts
├── server.ts             # Express full-stack proxy & API gateway
├── src/
│   ├── main.tsx          # React application root
│   ├── App.tsx           # Main application state & tabs
│   ├── index.css         # Tailwind CSS styling
│   ├── types.ts          # TypeScript interfaces
│   ├── components/
│   │   ├── Header.tsx                 # Branding, live clock, theme toggle & settings
│   │   ├── TabNavigation.tsx          # Interactive navigation bar
│   │   ├── IdToPinChecker.tsx         # ID-to-PIN lookup module
│   │   ├── PinVerifier.tsx            # PIN verification & tax obligations
│   │   ├── TaxServiceAreaLocator.tsx  # DTD Station locator module
│   │   ├── BulkProcessor.tsx          # Multi-ID processor & Excel export
│   │   ├── ActivityHistory.tsx        # Activity log & analytics dashboard
│   │   ├── ApiDocsAndSettingsModal.tsx# Developer keys & API playground modal
│   │   └── SeoFooter.tsx              # SEO guidelines & compliance FAQ
│   ├── services/
│   │   └── kraApi.ts                  # API client & fallback handler
│   └── utils/
│       ├── exportUtils.ts             # UTF-8 BOM CSV / Excel exporter
│       └── kraMockData.ts             # Deterministic sandbox generator
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
Feel free to fork, customize, and integrate into your own workflows.
