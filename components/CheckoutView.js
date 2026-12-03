"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import { api, inr, primeAudio, productFor } from "./format";

function ageMs(iso, now) {
  if (!iso) return Infinity;
  return now - new Date(iso).getTime();
}

export default function CheckoutView({ state, onError, onGoConnect }) {
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(Date.now());
  const box = state?.box;
  const cart = state?.cart;
  const reader = state?.reader;
  const tags = state?.tags || [];
  const products = state?.products || [];

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  async function run(name, body) {
    setBusy(name);
    try {
      if (name === "arm") primeAudio();
      await api("/api/box", body);
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy("");
    }
  }

  async function checkout(action) {
    setBusy(action);
    try {
      await api("/api/checkout", { action });
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy("");
    }
  }

  const baseline = new Set(box?.baseline || []);
  const inBox = [...baseline]
    .map((epc) => {
      const tag = tags.find((item) => item.epc === epc);
      const product = productFor(products, epc);
      const present = ageMs(tag?.lastSeen, now) <= (box?.missingMs || 2500);
      return { epc, product, present, rssi: tag?.rssi };
    })
    .sort((a, b) => Number(b.present) - Number(a.present) || (a.product?.productName || a.epc).localeCompare(b.product?.productName || b.epc));

  const payment = cart?.payment;
  const paid = payment?.status === "paid";
  const showCart = (cart?.items || []).length > 0 || paid;
  const priced = (cart?.items || []).filter((item) => !item.unregistered && item.price > 0);
  const total = priced.reduce((sum, item) => sum + Number(item.price), 0);

  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.35fr) minmax(300px, 0.8fr)" }, gap: 2.5 }}>
      <Stack spacing={2.5}>
        <Card sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
            <Box>
              <Typography variant="overline" color="text.secondary">
                Beauty Box Mini
              </Typography>
              <Typography variant="h4">{box?.phase === "watching" ? "Box is live" : box?.phase === "learning" ? "Reading the box" : "Ready when you are"}</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 560 }}>
                {box?.mode === "gate"
                  ? "A product is charged when its tag is scanned. Arm the box with the doorway clear."
                  : "A product is charged when its tag leaves the box and stops being read."}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              {box?.phase === "idle" ? (
                <Button variant="contained" size="large" disabled={Boolean(busy)} onClick={() => run("arm", { action: "arm" })}>
                  {busy === "arm" ? "Arming…" : "Arm the box"}
                </Button>
              ) : (
                <Button variant="outlined" color="inherit" disabled={Boolean(busy)} onClick={() => run("disarm", { action: "disarm" })}>
                  Disarm
                </Button>
              )}
            </Stack>
          </Stack>

          {box?.phase === "learning" ? <LinearProgress sx={{ mt: 2.5, borderRadius: 99 }} /> : null}

          {!reader?.connected ? (
            <Alert severity="info" sx={{ mt: 2.5 }} action={<Button color="inherit" size="small" onClick={onGoConnect}>Connect</Button>}>
              Connect the USB reader on the Inventory tab, or start demo mode to try the ten tags from your reader screen.
            </Alert>
          ) : null}

          <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ mt: 3, alignItems: { md: "center" } }}>
            <TextField
              select
              size="small"
              label="How a take is detected"
              value={box?.mode || "removal"}
              onChange={(event) => run("mode", { action: "mode", mode: event.target.value })}
              sx={{ minWidth: 260 }}
            >
              <MenuItem value="removal">Item leaves the box</MenuItem>
              <MenuItem value="gate">Item is scanned at the door</MenuItem>
            </TextField>
            <Box sx={{ flex: 1, px: 1, minWidth: 180 }}>
              <Typography variant="caption" color="text.secondary">
                Treat as taken after {((box?.missingMs || 2500) / 1000).toFixed(1)}s without a read
              </Typography>
              <Slider
                min={1}
                max={8}
                step={0.5}
                value={(box?.missingMs || 2500) / 1000}
                onChangeCommitted={(_, value) => run("missing", { action: "missing", missingMs: value * 1000 })}
                sx={{ color: "secondary.main" }}
              />
            </Box>
          </Stack>
        </Card>

        {paid ? (
          <Card sx={{ p: { xs: 3, md: 5 }, textAlign: "center", background: "linear-gradient(180deg, #F4F8F5 0%, #FFFCF8 70%)" }}>
            <CheckCircleRoundedIcon sx={{ fontSize: 64, color: "success.main" }} />
            <Typography variant="h3" sx={{ mt: 1 }}>
              Paid {inr(payment.amount)}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {(cart.paidItems || []).map((item) => item.productName).join(" · ") || "Payment received"}
            </Typography>
          </Card>
        ) : null}

        {showCart && !paid ? (
          <Card sx={{ p: { xs: 2.5, md: 3.5 } }}>
            <Typography variant="overline" color="primary">
              Taken from the box
            </Typography>
            <Stack spacing={1.5} sx={{ mt: 1 }}>
              {cart.items.map((item) => {
                const live = productFor(products, item.epc) || item;
                return (
                  <Stack key={item.epc} direction="row" spacing={2} sx={{ alignItems: "baseline", justifyContent: "space-between" }}>
                    <Box>
                      <Typography variant="h5">{live.productName || "Unregistered tag"}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ fontFamily: "ui-monospace, monospace" }}>
                        {live.sku ? `${live.sku} · ` : ""}
                        {item.epc}
                      </Typography>
                    </Box>
                    <Typography variant="h5">{live.unregistered || item.unregistered ? "—" : inr(live.price)}</Typography>
                  </Stack>
                );
              })}
            </Stack>
            <Divider sx={{ my: 2.5 }} />
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <Typography color="text.secondary">To pay</Typography>
              <Typography variant="h3">{inr(total)}</Typography>
            </Stack>
            {cart.items.some((item) => item.unregistered) ? (
              <Alert severity="warning" sx={{ mt: 2 }}>
                An unregistered tag was taken. Assign it on the Products tab. It is not included in the QR amount.
              </Alert>
            ) : null}
          </Card>
        ) : null}

        {!showCart && box?.phase === "watching" ? (
          <Card sx={{ p: { xs: 4, md: 6 }, textAlign: "center" }}>
            <ShoppingBagOutlinedIcon sx={{ fontSize: 42, color: "primary.main" }} />
            <Typography variant="h4" sx={{ mt: 1 }}>
              {inBox.filter((item) => item.present).length} products in the box
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              Take one out. Its name, price, and payment QR will appear here.
            </Typography>
          </Card>
        ) : null}
      </Stack>

      <Stack spacing={2.5}>
        <Card sx={{ p: 3, textAlign: "center" }}>
          <Typography variant="overline" color="text.secondary">
            Collect payment
          </Typography>
          {!showCart || paid ? (
            <Box sx={{ py: 5 }}>
              <Box sx={{ width: 180, height: 180, mx: "auto", borderRadius: 4, border: "1px dashed #E4D9D0", display: "grid", placeItems: "center" }}>
                <Typography color="text.secondary" sx={{ px: 2 }}>
                  QR appears when a product is taken
                </Typography>
              </Box>
              {!state?.razorpayConfigured ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  Add your Razorpay keys in `.env.local` to turn this into a live UPI and card QR.
                </Typography>
              ) : (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  Razorpay is connected.
                </Typography>
              )}
            </Box>
          ) : (
            <Stack spacing={2} sx={{ alignItems: "center", pt: 1 }}>
              {payment?.shortUrl ? (
                <Box sx={{ p: 1.5, bgcolor: "#fff", borderRadius: 3, border: "1px solid #E8DDD4" }}>
                  <QRCodeSVG value={payment.shortUrl} size={220} includeMargin={false} />
                </Box>
              ) : (
                <Box sx={{ width: 220, height: 220, display: "grid", placeItems: "center" }}>
                  {payment?.status === "preparing" || payment?.status === "creating" ? <CircularProgress /> : null}
                  {payment?.status === "needs_keys" || payment?.status === "error" || payment?.status === "needs_price" ? (
                    <Typography color="text.secondary">QR not created yet</Typography>
                  ) : null}
                </Box>
              )}
              <Typography variant="h4">{inr(payment?.amount || total)}</Typography>
              {payment?.status === "pending" ? (
                <Chip color="warning" label="Waiting for payment" />
              ) : null}
              {payment?.status === "preparing" ? <Chip label="Preparing the QR…" /> : null}
              {payment?.message ? (
                <Alert severity={payment.status === "error" ? "error" : "info"} sx={{ textAlign: "left", width: "100%" }}>
                  {payment.message}
                </Alert>
              ) : null}
              {payment?.shortUrl ? (
                <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>
                  {payment.shortUrl}
                </Typography>
              ) : null}
              <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                <Button color="inherit" onClick={() => checkout("dismiss")} disabled={Boolean(busy)}>
                  Not a sale
                </Button>
                {payment?.status === "error" ? (
                  <Button variant="outlined" onClick={() => checkout("retry")} disabled={Boolean(busy)}>
                    Try the QR again
                  </Button>
                ) : null}
                {reader?.simulating || payment?.status === "needs_keys" ? (
                  <Button variant="contained" onClick={() => checkout("demo-pay")} disabled={Boolean(busy) || total <= 0}>
                    Simulate payment
                  </Button>
                ) : null}
              </Stack>
            </Stack>
          )}
        </Card>

        <Card sx={{ p: 2.5 }}>
          <Typography variant="subtitle1" sx={{ fontFamily: "var(--font-serif), serif", mb: 1.5 }}>
            In the box
          </Typography>
          {box?.phase === "idle" ? (
            <Typography variant="body2" color="text.secondary">
              Arm the box and every tag in range is remembered. Taking one away opens the payment.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {inBox.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No tags learned yet. Keep the products inside the box and wait a moment.
                </Typography>
              ) : null}
              {inBox.map((item) => (
                <Stack key={item.epc} direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Stack direction="row" spacing={1.2} sx={{ alignItems: "center", minWidth: 0 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: item.present ? "success.main" : "warning.main", flex: "none" }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography noWrap>{item.product?.productName || "Unregistered tag"}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "ui-monospace, monospace" }}>
                        {item.product ? inr(item.product.price) : item.epc.slice(-8)}
                      </Typography>
                    </Box>
                  </Stack>
                  {reader?.simulating && item.present && box?.phase === "watching" ? (
                    <Button size="small" variant="text" onClick={() => run(item.epc, { action: "demo-take", epc: item.epc })}>
                      Take
                    </Button>
                  ) : null}
                  {reader?.simulating && !item.present ? (
                    <Button size="small" color="inherit" onClick={() => run(item.epc, { action: "demo-return", epc: item.epc })}>
                      Put back
                    </Button>
                  ) : null}
                </Stack>
              ))}
            </Stack>
          )}
          {reader?.simulating ? (
            <FormControlLabel control={<Switch size="small" checked disabled />} label="Demo reader is pretending to scan the box" sx={{ mt: 1 }} />
          ) : null}
        </Card>
      </Stack>
    </Box>
  );
}
