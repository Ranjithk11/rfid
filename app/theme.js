"use client";

import { createTheme } from "@mui/material/styles";

const theme = createTheme({
  palette: {
    primary: { main: "#8E3A52", dark: "#5C2434", contrastText: "#fffaf7" },
    secondary: { main: "#23423A", contrastText: "#f4f7f5" },
    success: { main: "#2E7D57" },
    warning: { main: "#A56B2A" },
    error: { main: "#9C3B36" },
    background: { default: "#F3EEE8", paper: "#FFFCF8" },
    text: { primary: "#241C1A", secondary: "#6E625C" },
    divider: "#E4D9D0",
  },
  shape: { borderRadius: 16 },
  typography: {
    fontFamily: "var(--font-sans), Outfit, sans-serif",
    h1: { fontFamily: "var(--font-serif), Fraunces, serif", fontWeight: 560, letterSpacing: "-0.04em" },
    h2: { fontFamily: "var(--font-serif), Fraunces, serif", fontWeight: 560, letterSpacing: "-0.03em" },
    h3: { fontFamily: "var(--font-serif), Fraunces, serif", fontWeight: 560, letterSpacing: "-0.03em" },
    h4: { fontFamily: "var(--font-serif), Fraunces, serif", fontWeight: 560 },
    h5: { fontFamily: "var(--font-serif), Fraunces, serif", fontWeight: 560 },
    button: { textTransform: "none", fontWeight: 650, letterSpacing: 0 },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { borderRadius: 999, paddingInline: 18, boxShadow: "none" },
        contained: { boxShadow: "none" },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
          boxShadow: "0 18px 50px rgba(70, 36, 28, 0.06)",
          border: "1px solid #E8DDD4",
        },
      },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 650, minHeight: 48 } } },
    MuiTableCell: {
      styleOverrides: {
        head: { fontWeight: 700, color: "#6E625C", background: "#FFFCF8" },
      },
    },
  },
});

export default theme;
