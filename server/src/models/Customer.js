import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, index: true },
    // Not unique: families and friends often share one number.
    contactNumber: { type: String, required: true, trim: true, index: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true }, // false = soft deleted
  },
  { timestamps: true, versionKey: false },
);

export default mongoose.model('Customer', customerSchema);
