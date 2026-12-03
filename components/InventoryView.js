"use client";

import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CableIcon from "@mui/icons-material/Cable";
import { api, clock, csvEscape, inr, productFor } from "./format";

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

function rssiColor(rssi) {
  if (rssi == null) return "text.secondary";
  if (rssi >= -45) return "success.main";
  if (rssi >= -60) return "warning.main";
  return "error.main";
}

export default function InventoryView({ state, onError, onAssign }) {
  const reader = state?.reader;
  const tags = state?.tags || [];
  const products = state?.products || [];
  const [ports, setPorts] = useState([]);
  const [path, setPath] = useState("");
  const [baudRate, setBaudRate] = useState(115200);
  const [busy, setBusy] = useState("");
  const [showLog, setShowLog] = useState(false);

  async function loadPorts() {
    try {
      const data = await api("/api/ports");
      setPorts(data.ports || []);
      setPath((current) => current || data.ports?.[0]?.path || "");
    } catch (error) {
      onError(error.message);
    }
  }

  useEffect(() => {
    loadPorts();
  }, []);

  async function readerAction(action, extra) {
    setBusy(action);
    try {
      await api("/api/reader", { action, ...extra });
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy("");
    }
  }

  function exportCsv() {
    const header = ["EPC", "Product Name", "SKU", "Price", "Read Count", "RSSI (dBm)", "Last Seen"];
    const lines = tags.map((tag) => {
      const product = productFor(products, tag.epc);
      return [tag.epc, product?.productName || "", product?.sku || "", product?.price ?? "", tag.count, tag.rssi ?? "", tag.lastSeen]
        .map(csvEscape)
        .join(",");
    });
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "beauty-box-inventory.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const connected = Boolean(reader?.connected);
  const scanning = reader?.inventory === "active" || reader?.inventory === "polling";

  return (
    <Stack spacing={2.5}>
      <Card sx={{ p: 2.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 2 }}>
          <CableIcon color="primary" />
          <Typography variant="h5">Reader connection</Typography>
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.4fr 0.6fr auto auto" }, gap: 1.5, alignItems: "center" }}>
          <TextField
            select
            label="Reader"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            disabled={connected}
            helperText={
              ports.length
                ? "Close RFID Reader Demo before connecting. USB HID does not use the baud rate."
                : "No reader on the computer running this app. Plug it into that computer, close RFID Reader Demo, then refresh."
            }
          >
            {ports.length === 0 ? <MenuItem value="">No reader found</MenuItem> : null}
            {ports.map((port) => (
              <MenuItem key={port.path} value={port.path}>
                {port.friendlyName || port.path}
                {port.manufacturer ? ` · ${port.manufacturer}` : ""}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Baud"
            value={baudRate}
            onChange={(event) => setBaudRate(Number(event.target.value))}
            disabled={connected || /hid#|vid_04d8/i.test(path)}
            helperText={/hid#|vid_04d8/i.test(path) ? "USB HID ignores baud." : "COM only. Try 115200, then 9600."}
          >
            {BAUD_RATES.map((rate) => (
              <MenuItem key={rate} value={rate}>
                {rate}
              </MenuItem>
            ))}
          </TextField>
          <Button variant="text" onClick={loadPorts} disabled={connected}>
            Refresh
          </Button>
          {connected && !reader?.simulating ? (
            <Button variant="outlined" color="inherit" disabled={Boolean(busy)} onClick={() => readerAction("disconnect")}>
              Disconnect
            </Button>
          ) : (
            <Button variant="contained" disabled={!path || Boolean(busy) || reader?.simulating} onClick={() => readerAction("connect", { path, baudRate })}>
              {busy === "connect" ? "Connecting…" : "Connect"}
            </Button>
          )}
        </Box>
        <Stack direction="row" spacing={1.2} sx={{ mt: 2, flexWrap: "wrap" }}>
          {reader?.simulating ? null : scanning ? (
            <Button variant="outlined" color="secondary" disabled={Boolean(busy)} onClick={() => readerAction("stop")}>
              Stop inventory
            </Button>
          ) : (
            <Button variant="contained" color="secondary" disabled={!connected || Boolean(busy)} onClick={() => readerAction("start")}>
              {busy === "start" ? "Starting…" : "Start inventory"}
            </Button>
          )}
          {reader?.simulating ? (
            <Button variant="outlined" color="inherit" disabled={Boolean(busy)} onClick={() => readerAction("stop-simulate")}>
              Stop demo reader
            </Button>
          ) : (
            <Button variant="outlined" disabled={connected || Boolean(busy)} onClick={() => readerAction("simulate")}>
              Use demo reader
            </Button>
          )}
          <Chip
            label={reader?.simulating ? "Demo" : connected ? reader.path : "Not connected"}
            color={connected ? "success" : "default"}
            variant={connected ? "filled" : "outlined"}
          />
          <Chip label={reader?.inventory === "off" ? "Idle" : reader?.inventory === "polling" ? "Polling" : reader?.inventory === "starting" ? "Starting" : "Streaming"} variant="outlined" />
        </Stack>
        {reader?.infoText ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            {reader.infoText}
          </Typography>
        ) : null}
        {reader?.lastError ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {reader.lastError}
          </Alert>
        ) : null}
        {reader?.hint ? (
          <Alert severity="warning" sx={{ mt: 2 }}>
            {reader.hint}
          </Alert>
        ) : null}
        {!reader?.serialportReady && reader?.serialportError ? (
          <Alert severity="warning" sx={{ mt: 2 }}>
            The USB serial driver did not load ({reader.serialportError}). Demo mode still works. Re-run npm install if the reader is plugged in.
          </Alert>
        ) : null}
      </Card>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
        <Card sx={{ p: 2.5 }}>
          <Typography variant="overline" color="text.secondary">
            Unique tags
          </Typography>
          <Typography variant="h3">{state?.totals?.unique || 0}</Typography>
        </Card>
        <Card sx={{ p: 2.5 }}>
          <Typography variant="overline" color="text.secondary">
            Total reads
          </Typography>
          <Typography variant="h3">{state?.totals?.reads || 0}</Typography>
        </Card>
      </Box>

      <Card sx={{ overflow: "hidden" }}>
        <Stack direction="row" spacing={1} sx={{ p: 2, justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6" sx={{ fontFamily: "var(--font-serif), serif" }}>
            Live tags
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button color="inherit" onClick={exportCsv} disabled={!tags.length}>
              Export CSV
            </Button>
            <Button color="inherit" onClick={() => api("/api/box", { action: "clear-tags" }).catch((error) => onError(error.message))} disabled={!tags.length}>
              Clear table
            </Button>
          </Stack>
        </Stack>
        <Box sx={{ overflow: "auto", maxHeight: 560 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Product name</TableCell>
                <TableCell>EPC number</TableCell>
                <TableCell align="right">Read count</TableCell>
                <TableCell align="right">RSSI (dBm)</TableCell>
                <TableCell>Last seen</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tags.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <Typography color="text.secondary" sx={{ py: 3 }}>
                      Start inventory. Tags the reader sees will show up here.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : null}
              {tags.map((tag) => {
                const product = productFor(products, tag.epc);
                return (
                  <TableRow key={tag.epc} hover>
                    <TableCell>
                      {product ? (
                        <Box>
                          <Typography sx={{ fontWeight: 700 }}>{product.productName}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {product.sku} · {inr(product.price)}
                          </Typography>
                        </Box>
                      ) : (
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                          <Chip size="small" color="warning" label="Unregistered tag" />
                          <Button size="small" onClick={() => onAssign(tag.epc)}>
                            Assign
                          </Button>
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell sx={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }}>{tag.epc}</TableCell>
                    <TableCell align="right">{tag.count}</TableCell>
                    <TableCell align="right" sx={{ color: rssiColor(tag.rssi), fontWeight: 700 }}>
                      {tag.rssi == null ? "—" : tag.rssi}
                    </TableCell>
                    <TableCell sx={{ fontVariantNumeric: "tabular-nums" }}>{clock(tag.lastSeen)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      </Card>

      <Card sx={{ p: 2 }}>
        <Button color="inherit" onClick={() => setShowLog((value) => !value)}>
          {showLog ? "Hide" : "Show"} reader log
        </Button>
        <Collapse in={showLog}>
          <Box sx={{ mt: 1, p: 1.5, bgcolor: "#241C1A", color: "#F6E7C1", borderRadius: 2, fontFamily: "ui-monospace, monospace", fontSize: 12, maxHeight: 240, overflow: "auto" }}>
            {(state?.logs || []).length === 0 ? <div>Waiting for frames.</div> : null}
            {(state?.logs || []).map((entry, index) => (
              <div key={`${entry.t}-${index}`}>
                {entry.t} {entry.line}
              </div>
            ))}
          </Box>
        </Collapse>
      </Card>
    </Stack>
  );
}
