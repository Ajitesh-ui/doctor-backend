import mongoose from "mongoose";

const connectDB = async () => {
    mongoose.connection.on('connected', () => console.log("Database Connected"));
    try {
        await mongoose.connect(`${process.env.MONGODB_URI}`, {
            serverSelectionTimeoutMS: 30000,
            socketTimeoutMS: 30000,
            retryWrites: true
        });
    } catch (error) {
        console.log("❌ MongoDB Connection Error:", error.message);
        throw error;
    }
}

export default connectDB;