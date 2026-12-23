# LitasDark — Privacy-First In-Browser PDF Suite

<div align="center">
  <br />
  
  [![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
  [![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactjs.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
  [![Heroicons](https://img.shields.io/badge/Heroicons-06B6D4?style=for-the-badge&logo=react&logoColor=white)](https://heroicons.com/)

  <p align="center">
    <b>100% Client-Side. Zero Server Uploads. High-Performance Web Processing.</b>
    <br />
    A fast, privacy-focused PDF suite that processes documents entirely inside your browser memory.
  </p>
</div>

---

## 🚀 Overview

**LitasDark** is a high-performance, client-side PDF utility suite designed with absolute privacy in mind. Every PDF operation — whether compressing, converting, merging, or cleansing metadata — executes **100% inside your browser** using Web Workers, `pdf-lib`, and `pdfjs-dist`. Zero document bytes are ever uploaded to an external server.

---

## ✨ Suite of Tools

### ⚡ Optimize PDF
- **Picture shrinking**: Re-saves pictures at the resolution they are shown at. Text, fonts, and links are not touched.
- **Three levels or custom**: Light, Balanced, Smallest, or your own resolution and quality.
- **Smart Size Guard**: Detects already-optimized files (**`ALREADY OPTIMIZED`**) and protects against size bloat.

### 🌙 Dark Mode PDF
- Recolours the PDF itself, so text stays sharp, searchable, and selectable.
- Six themes, with a preview that is the real result.
- Photos keep their natural colours, coloured text keeps its hue, and scans go dark.

### 🥞 Merge PDFs
- Combines multiple PDF files into a single structured document with customizable page ordering.

### ✂️ Split PDF
- Takes out a range of pages, or cuts the PDF into separate files in one zip.

### 🔄 Rotate PDF
- Turns every page by 90°, 180°, or 270°.

### 📤 Extract Pages
- Pulls selected page numbers or ranges out into a new standalone PDF document.

### 🖼️ Images to PDF
- Turns PNG, JPG, and WebP images into one PDF, with phone photos the right way up.

### 🛡️ Cleanse Metadata
- Sanitizes document properties — stripping EXIF tags, author details, title metadata, creation dates, and producer signatures.

---

## 🔒 Privacy & Architecture

- **Client-Side RAM Processing**: Files stay in local browser memory and are discarded as soon as processing completes or the workspace is reset.
- **Web Worker Offloading**: Heavy PDF manipulation runs asynchronously in `optimizer.worker.ts`, keeping the main UI responsive at 60 FPS.
- **Unified Heroicons System**: Cohesive, semantic iconography using `@heroicons/react/24/outline` for visual clarity and accessibility.

---

## 🛠️ Development & Usage

### Prerequisites
- **Node.js**: v22 or higher
- **npm**: v9 or higher

### Getting Started

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Start Development Server**:
   ```bash
   npm run dev
   ```

3. **Lint Codebase**:
   ```bash
   npm run lint
   ```

4. **Build for Production**:
   ```bash
   npm run build
   ```

---

## 📄 License

Distributed under the MIT License.
