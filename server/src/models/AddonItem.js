import mongoose from 'mongoose';

// Catalog of optional rentals (paddle rental, ball rental...). An empty catalog hides add-ons in the UI.
const addonItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'unitPrice must be a whole number of pesos.' },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false },
);

export default mongoose.model('AddonItem', addonItemSchema);
