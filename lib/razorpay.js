function keys() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  return { keyId, keySecret };
}

function razorpayConfigured() {
  const { keyId, keySecret } = keys();
  return Boolean(keyId && keySecret);
}

async function razorpay(pathname, { method = "GET", body } = {}) {
  const { keyId, keySecret } = keys();
  if (!keyId || !keySecret) {
    const error = new Error("Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env.local and restart.");
    error.code = "NO_KEYS";
    throw error;
  }

  const response = await fetch(`https://api.razorpay.com/v1${pathname}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.description || `Razorpay returned ${response.status}.`);
  }
  return data;
}

async function createPaymentLink({ amountPaise, description, notes }) {
  const data = await razorpay("/payment_links", {
    method: "POST",
    body: {
      amount: amountPaise,
      currency: "INR",
      accept_partial: false,
      description: String(description || "Beauty Box").slice(0, 255),
      notify: { sms: false, email: false },
      reminder_enable: false,
      notes,
      expire_by: Math.floor(Date.now() / 1000) + 15 * 60,
    },
  });
  return {
    linkId: data.id,
    shortUrl: data.short_url,
    status: data.status,
  };
}

async function getPaymentLinkStatus(linkId) {
  const data = await razorpay(`/payment_links/${encodeURIComponent(linkId)}`);
  return data.status;
}

module.exports = {
  razorpayConfigured,
  createPaymentLink,
  getPaymentLinkStatus,
};
