import mongoose from 'mongoose';

// One line per reservation an admin removed for good: who, when, and what the record held. The reservation itself
// (and its payments) is gone from every screen and report; this is the only trace, so a mistake can be traced.
const deletionLogSchema = new mongoose.Schema(
  {
    reservationCode: { type: String, required: true, index: true },
    customerName: { type: String, default: '' },
    courtName: { type: String, default: '' },
    date: { type: String, required: true },
    startHour: { type: Number, required: true },
    endHour: { type: Number, required: true },
    status: { type: String, default: '' },
    totalAmount: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 }, // money that was on the record when it was removed
    paymentCount: { type: Number, default: 0 },
    reason: { type: String, default: '' },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deletedByName: { type: String, default: '' },
  },
  { timestamps: { createdAt: 'deletedAt', updatedAt: false }, versionKey: false },
);

export default mongoose.model('DeletionLog', deletionLogSchema);
