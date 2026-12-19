import mongoose from 'mongoose';

// Singleton: exactly one document, found by key "main".
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    venueName: { type: String, default: 'My Pickleball Venue', trim: true },
    // Business details, printed on receipts and on the availability image. Placeholders until an admin fills them in;
    // an older settings document without them gets these defaults when it is read.
    venueAddress: { type: String, default: '[Venue address]', trim: true },
    contactNumber: { type: String, default: '[Contact number]', trim: true },
    facebookPage: { type: String, default: '[Facebook page]', trim: true },
    bookingLink: { type: String, default: '[Booking link]', trim: true },
    openHour: { type: Number, default: 6, min: 0, max: 23 }, // first slot starts here
    closeHour: { type: Number, default: 22, min: 1, max: 24 }, // last slot ends here (last start = closeHour - 1)
    peakStartHour: { type: Number, default: 17, min: 0, max: 23 },
    peakEndHour: { type: Number, default: 22, min: 1, max: 24 },
  },
  { timestamps: true, versionKey: false },
);

// Returns the one settings document, creating it with defaults on first use.
settingSchema.statics.getMain = function getMain() {
  return this.findOneAndUpdate(
    { key: 'main' },
    { $setOnInsert: { key: 'main' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
};

export default mongoose.model('Setting', settingSchema);
