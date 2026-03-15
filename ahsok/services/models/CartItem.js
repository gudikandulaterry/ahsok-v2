import mongoose from "mongoose";

const cartItemSchema = new mongoose.Schema({
  customerId: { 
    type: mongoose.Schema.Types.Mixed, // Allow both string IDs and ObjectIds
    ref: "Customer", 
    required: true 
  },
  productId: { 
    type: mongoose.Schema.Types.Mixed, // Allow both string IDs and ObjectIds
    ref: "Product", 
    required: true 
  },
  quantity: { type: Number, default: 1 },
});

export const CartItem = mongoose.model("CartItem", cartItemSchema);
