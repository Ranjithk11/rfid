"use client";

import { useEffect, useState } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

const empty = { epc: "", productName: "", sku: "", price: "" };

export default function ProductDialog({ draft, onClose, onSave }) {
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(draft ? { ...empty, ...draft, price: draft.price ?? "" } : empty);
    setError("");
  }, [draft]);

  if (!draft) return null;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onSave({
        epc: form.epc,
        productName: form.productName,
        sku: form.sku,
        price: form.price === "" ? 0 : Number(form.price),
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontFamily: "var(--font-serif), serif" }}>Assign this tag</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="EPC number" value={form.epc} InputProps={{ readOnly: true }} />
          <TextField label="Product name" value={form.productName} onChange={set("productName")} autoFocus />
          <TextField label="SKU / description" value={form.sku} onChange={set("sku")} />
          <TextField label="Price (INR)" type="number" value={form.price} onChange={set("price")} inputProps={{ min: 0, step: "1" }} />
          {error ? (
            <Typography color="error" variant="body2">
              {error}
            </Typography>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} color="inherit">
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          Save product
        </Button>
      </DialogActions>
    </Dialog>
  );
}
