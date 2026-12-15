import mongoose from 'mongoose';

// One document per booked hour. This collection is what makes double-booking impossible:
// the unique partial index below rejects a second active slot for the same court, date and hour.
const slotSchema = new mongoose.Schema(
  {
    reservation: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation', required: true, index: true },
    court: { type: mongoose.Schema.Types.ObjectId, ref: 'Court', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    hour: { type: Number, required: true, min: 0, max: 23, validate: Number.isInteger },
    rate: { type: Number, required: true, min: 0 }, // price snapshot at booking time
    isActive: { type: Boolean, default: true }, // false once the reservation is cancelled
  },
  { timestamps: true, versionKey: false },
);

// Partial indexes cannot filter on "status != cancelled", so a boolean flag is used instead.
slotSchema.index(
  { court: 1, date: 1, hour: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);
// Powers the daily schedule grid.
slotSchema.index({ date: 1, isActive: 1 });

export default mongoose.model('Slot', slotSchema);
