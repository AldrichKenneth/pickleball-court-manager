import mongoose from 'mongoose';

// Rates are whole pesos per hour.
const courtSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    type: { type: String, enum: ['indoor', 'outdoor'], default: 'outdoor' },
    status: { type: String, enum: ['active', 'maintenance'], default: 'active' },
    offPeakRate: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'offPeakRate must be a whole number of pesos.' },
    },
    peakRate: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'peakRate must be a whole number of pesos.' },
    },
    notes: { type: String, trim: true, default: '' },
    // Position in every list and in the schedule columns. Courts made before reordering existed have none and
    // sort by name until the admin drags them; see courtOrder below.
    sortOrder: { type: Number, min: 0, index: true },
  },
  { timestamps: true, versionKey: false },
);

// Use this wherever courts are listed, so the whole app shows the same order the admin chose.
export const courtOrder = { sortOrder: 1, name: 1 };

export default mongoose.model('Court', courtSchema);
