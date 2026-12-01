# Contributing to OpenKRA

Thank you for your interest in contributing to **OpenKRA**! We welcome bug reports, feature requests, pull requests, and documentation improvements.

## 🚀 Getting Started

1. **Fork the repository** on GitHub.
2. **Clone your fork**:
   ```bash
   git clone https://github.com/your-username/openkra-pin-checker.git
   cd openkra-pin-checker
   ```
3. **Install dependencies**:
   ```bash
   npm install
   ```
4. **Start the local development server**:
   ```bash
   npm run dev
   ```
   The application runs on `http://localhost:3000`.

5. **Build and test**:
   ```bash
   npm run build
   npm run lint
   ```

## 📋 Guidelines

- **TypeScript**: Ensure strict type safety without `any` overrides where possible.
- **Tailwind CSS**: Maintain consistency with Kenyan Government eServices theme standards (`#F6821F` primary amber/orange).
- **Offline & Sandbox**: Always ensure the deterministic sandbox engine works seamlessly when KRA live keys are not configured.
- **Excel Compat**: Ensure CSV exports include the UTF-8 BOM (`\uFEFF`) for full Microsoft Excel compatibility.

## 📄 License
By contributing, you agree that your contributions will be licensed under the project's [MIT License](LICENSE).
