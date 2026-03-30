import mongoose from "mongoose";
import doctorModel from "./models/doctorModel.js";

async function main() {
  await mongoose.connect("mongodb://localhost:27017/doctor_sahab");
  const docs = await doctorModel.find({}).select("name image email");
  console.log(JSON.stringify(docs, null, 2));
  mongoose.disconnect();
}
main();
