"use client";

import Card from "@mui/material/Card";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { clock, inr } from "./format";

export default function SalesView({ state }) {
  const sales = state?.sales || [];
  return (
    <Card sx={{ overflow: "auto" }}>
      <Typography variant="h5" sx={{ p: 2.5, pb: 0 }}>
        Payments
      </Typography>
      <Typography color="text.secondary" sx={{ px: 2.5, pt: 0.5, pb: 1 }}>
        Each paid QR is stored on this computer in data/store.json.
      </Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Time</TableCell>
            <TableCell>Products</TableCell>
            <TableCell align="right">Amount</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Reference</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {sales.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5}>
                <Typography color="text.secondary" sx={{ py: 3 }}>
                  No payments yet.
                </Typography>
              </TableCell>
            </TableRow>
          ) : null}
          {sales.map((sale) => (
            <TableRow key={sale.id} hover>
              <TableCell>{clock(sale.createdAt).slice(0, 8)}</TableCell>
              <TableCell>{(sale.items || []).map((item) => item.productName).join(", ")}</TableCell>
              <TableCell align="right">{inr(sale.amount)}</TableCell>
              <TableCell>{sale.status}</TableCell>
              <TableCell sx={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }}>{sale.id}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
