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
  },
  { timestamps: true, versionKey: false },
);

export default mongoose.model('Court', courtSchema);
