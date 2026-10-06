import mongoose from 'mongoose';

const { Schema } = mongoose;

// Not tenant-scoped - a small, mostly-static reference table of what tenants
// can subscribe to, managed by platform superadmins only.
const planSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    priceZAR: { type: Number, required: true, min: 0 },
    billingInterval: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
    limits: {
      maxStaff: { type: Number, required: true, min: 1 },
      // null means unlimited - superadmins used to fake this with an
      // arbitrarily large number (e.g. 111594), which is both ugly in the
      // UI and a landmine if anything ever actually compared against it.
      maxAppointmentsPerMonth: { type: Number, default: null, min: 1 },
      customDomainAllowed: { type: Boolean, default: false },
    },
    // Messaging used to be a metered WhatsApp-messages-per-month limit
    // (limits.whatsappMessagesPerMonth, now removed) tied to WATI's
    // per-message cost. It's now unlimited in-app messaging on every plan
    // with nothing per-message to meter, so there's no longer a number
    // that varies by tier - the feature is shown as a constant in the
    // pricing UI instead of a stored field here.
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Plan = mongoose.models.Plan || mongoose.model('Plan', planSchema);
