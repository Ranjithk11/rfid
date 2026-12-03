"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api, clock, inr } from "./format";

const blank = { epc: "", productName: "", sku: "", price: "" };

export default function ProductsView({ state, onError }) {
  const [form, setForm] = useState(blank);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const scanBase = useRef(new Map());
  const formRef = useRef(null);
  const tags = state?.tags || [];
  const products = state?.products || [];

  useEffect(() => {
    if (!scanning) return undefined;
    for (const tag of tags) {
      if ((tag.count || 0) > (scanBase.current.get(tag.epc) || 0)) {
        setForm((current) => ({ ...current, epc: tag.epc }));
        setScanning(false);
        break;
      }
    }
    return undefined;
  }, [scanning, tags]);

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  function startScan() {
    scanBase.current = new Map(tags.map((tag) => [tag.epc, tag.count]));
    setScanning(true);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api("/api/products", {
        epc: form.epc,
        productName: form.productName,
        sku: form.sku,
        price: form.price === "" ? 0 : Number(form.price),
      });
      setForm(blank);
      setScanning(false);
    } catch (error) {
      onError(error.message);
    } finally {
      setSaving(false);
    }
  }

  function edit(product) {
    setForm({
      epc: product.epc,
      productName: product.productName,
      sku: product.sku || "",
      price: product.price,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function confirmDelete() {
    try {
      await api("/api/products", { action: "delete", epc: pendingDelete.epc });
      setPendingDelete(null);
    } catch (error) {
      onError(error.message);
    }
  }

  return (
    <Stack spacing={2.5}>
      <Card ref={formRef} component="form" onSubmit={save} sx={{ p: { xs: 2.5, md: 3 } }}>
        <Typography variant="h5">Map an EPC to a product</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2.5 }}>
          The ten tags from your reader screen are already listed with sample names. Change the name and price to match what is in the box.
        </Typography>
        <BoxGrid>
          <TextField
            label="EPC number"
            value={form.epc}
            onChange={set("epc")}
            required
            InputProps={{ sx: { fontFamily: "ui-monospace, monospace" } }}
          />
          <Button variant={scanning ? "contained" : "outlined"} onClick={startScan} disabled={!state?.reader?.connected} sx={{ height: 56 }}>
            {scanning ? "Waiting for a tag…" : "Scan tag to auto-fill"}
          </Button>
          <TextField label="Product name" value={form.productName} onChange={set("productName")} required />
          <TextField label="SKU / description" value={form.sku} onChange={set("sku")} />
          <TextField label="Price (INR)" type="number" value={form.price} onChange={set("price")} required inputProps={{ min: 0, step: "1" }} />
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? "Saving…" : "Save mapping"}
            </Button>
            <Button
              type="button"
              color="inherit"
              onClick={() => {
                setForm(blank);
                setScanning(false);
              }}
            >
              Clear
            </Button>
          </Stack>
        </BoxGrid>
      </Card>

      <Card sx={{ overflow: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Product</TableCell>
              <TableCell>EPC</TableCell>
              <TableCell>SKU</TableCell>
              <TableCell align="right">Price</TableCell>
              <TableCell>Updated</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {products.map((product) => (
              <TableRow key={product.epc} hover>
                <TableCell>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography sx={{ fontWeight: 700 }}>{product.productName}</Typography>
                    {product.sample ? <Chip size="small" label="Sample" variant="outlined" /> : null}
                  </Stack>
                </TableCell>
                <TableCell sx={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }}>{product.epc}</TableCell>
                <TableCell>{product.sku}</TableCell>
                <TableCell align="right">{inr(product.price)}</TableCell>
                <TableCell>{clock(product.updatedAt).slice(0, 8)}</TableCell>
                <TableCell align="right">
                  <Button size="small" onClick={() => edit(product)}>
                    Edit
                  </Button>
                  <Button size="small" color="error" onClick={() => setPendingDelete(product)}>
                    Delete
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)}>
        <DialogTitle>Remove {pendingDelete?.productName}?</DialogTitle>
        <DialogActions>
          <Button color="inherit" onClick={() => setPendingDelete(null)}>
            Keep
          </Button>
          <Button color="error" variant="contained" onClick={confirmDelete}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function BoxGrid({ children }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 16,
        alignItems: "center",
      }}
    >
      {children}
    </div>
  );
}
