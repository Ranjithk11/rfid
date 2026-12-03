"use client";

import { useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import CheckoutView from "../components/CheckoutView";
import InventoryView from "../components/InventoryView";
import ProductDialog from "../components/ProductDialog";
import ProductsView from "../components/ProductsView";
import SalesView from "../components/SalesView";
import useBoxState from "../components/useBoxState";
import { api, chime, inr } from "../components/format";

export default function HomePage() {
  const { state, wsStatus } = useBoxState();
  const [tab, setTab] = useState(0);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(null);
  const previousCart = useRef(0);

  useEffect(() => {
    const count = state?.cart?.items?.length || 0;
    if (count > previousCart.current) chime();
    previousCart.current = count;
  }, [state?.cart?.items?.length]);

  const reader = state?.reader;
  const cartCount = state?.cart?.items?.length || 0;
  const readerLabel = reader?.simulating ? "Demo reader" : reader?.connected ? reader.path : "Reader off";

  return (
    <Box sx={{ minHeight: "100vh" }}>
      <AppBar position="sticky" elevation={0} color="inherit" sx={{ borderBottom: "1px solid", borderColor: "divider", bgcolor: "rgba(255,252,248,0.92)", backdropFilter: "blur(16px)" }}>
        <Toolbar sx={{ gap: 2, minHeight: 72 }}>
          <Stack direction="row" spacing={1.2} sx={{ alignItems: "center", mr: 1 }}>
            <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: "primary.main", display: "grid", placeItems: "center" }}>
              <Box sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: "#F6D7DE" }} />
            </Box>
            <Box>
              <Typography sx={{ fontFamily: "var(--font-serif), serif", fontSize: 22, lineHeight: 1 }}>Beauty Box</Typography>
              <Typography variant="caption" color="text.secondary">
                Mini checkout
              </Typography>
            </Box>
          </Stack>
          <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ flex: 1 }} variant="scrollable">
            <Tab label="Checkout" />
            <Tab label="Live inventory" />
            <Tab label="Products" />
            <Tab label="Sales" />
          </Tabs>
          <Chip size="small" label={wsStatus === "live" ? "Live" : "Reconnecting"} color={wsStatus === "live" ? "success" : "warning"} />
          <Chip size="small" variant="outlined" label={readerLabel} />
        </Toolbar>
      </AppBar>

      <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, md: 3 }, py: 3 }}>
        {!state ? (
          <Typography color="text.secondary">Connecting to the box…</Typography>
        ) : (
          <Stack spacing={2.5}>
            {tab !== 0 && cartCount > 0 ? (
              <Alert
                severity="info"
                action={
                  <Button color="inherit" size="small" onClick={() => setTab(0)}>
                    Take payment
                  </Button>
                }
              >
                {cartCount === 1 ? "A product was taken" : `${cartCount} products were taken`} · {inr(state.cart.total)}
              </Alert>
            ) : null}
            {tab === 0 ? <CheckoutView state={state} onError={setError} onGoConnect={() => setTab(1)} /> : null}
            {tab === 1 ? <InventoryView state={state} onError={setError} onAssign={(epc) => setDraft({ epc, productName: "", sku: "", price: "" })} /> : null}
            {tab === 2 ? <ProductsView state={state} onError={setError} /> : null}
            {tab === 3 ? <SalesView state={state} /> : null}
          </Stack>
        )}
      </Box>

      <ProductDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSave={(input) => api("/api/products", input)}
      />
      <Snackbar open={Boolean(error)} autoHideDuration={6000} onClose={() => setError("")} message={error} />
    </Box>
  );
}
