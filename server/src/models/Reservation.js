import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const wholePesos = { type: Number, min: 0, validate: { validator: Number.isInteger, message: 'Must be whole pesos.' } };

const paymentSchema = new mongoose.Schema({
  amount: { ...wholePesos, required: true },
  method: { type: String, enum: ['cash', 'gcash', 'other'], default: 'cash' },
  referenceNo: { type: String, trim: true, default: '' },
  paidAt: { type: Date, default: Date.now },
  receivedBy: { type: ObjectId, ref: 'User' },
  // A voided payment stays in the list for the audit trail but no longer counts towards amountPaid.
  voidedAt: Date,
  voidedBy: { type: ObjectId, ref: 'User' },
  voidReason: { type: String, trim: true },
});

// Snapshot of the add-on at booking time, so later price changes do not alter old bookings.
const addOnSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'AddonItem' },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    unitPrice: { ...wholePesos, required: true },
  },
  { _id: true },
);

const reservationSchema = new mongoose.Schema(
  {
    reservationCode: { type: String, required: true, unique: true }, // PB-YYYYMMDD-NNN, YYYYMMDD = play date
    customer: { type: ObjectId, ref: 'Customer', required: true },
    court: { type: ObjectId, ref: 'Court', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    startHour: { type: Number, required: true, min: 0, max: 23 },
    endHour: { type: Number, required: true, min: 1, max: 24 }, // exclusive: 18 to 20 = 6 PM to 8 PM
    hours: { type: Number, required: true, min: 1 },
    totalAmount: { ...wholePesos, required: true },
    amountPaid: { ...wholePesos, default: 0 },
    paymentStatus: { type: String, enum: ['unpaid', 'partial', 'paid'], default: 'unpaid' },
    status: { type: String, enum: ['reserved', 'completed', 'no_show', 'cancelled'], default: 'reserved' },
    payments: [paymentSchema],
    addOns: [addOnSchema],
    notes: { type: String, trim: true, default: '' },
    createdBy: { type: ObjectId, ref: 'User' },
    cancelledAt: Date,
    cancelReason: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false },
);

reservationSchema.index({ date: 1, court: 1 });
reservationSchema.index({ customer: 1 });
reservationSchema.index({ paymentStatus: 1 });
reservationSchema.index({ 'payments.paidAt': 1 }); // the revenue report finds payments by the day they were taken

export default mongoose.model('Reservation', reservationSchema);
