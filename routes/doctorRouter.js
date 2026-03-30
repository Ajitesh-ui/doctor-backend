import express from "express";
import {
  appointmentCancel,
  appointmentComplete,
  appointmentsDoctor,
  createZoomMeeting,
  doctorDashboard,
  doctorList,
  doctorProfile,
  getAppointmentForAi,
  getDoctorById,
  loginDoctor,
  savePrescription,
  saveTranscript,
  updateProfile,
  uploadImage,
  zoomCallback
} from "../controllers/doctorController.js";
import authDoctor from "../middlewares/authDoctor.js";
import upload from "../middlewares/multer.js";

const doctorRouter = express.Router();

// Specific routes FIRST (before wildcard :docId)
doctorRouter.get("/dashboard", authDoctor, doctorDashboard);
doctorRouter.get('/zoom-callback', zoomCallback);
doctorRouter.post("/create-zoom-meeting", authDoctor, createZoomMeeting);
doctorRouter.get("/appointments", authDoctor, appointmentsDoctor);
doctorRouter.post("/complete-appointment", authDoctor, appointmentComplete);
doctorRouter.post("/cancel-appointment", authDoctor, appointmentCancel);
doctorRouter.get("/profile", authDoctor, doctorProfile);
doctorRouter.post("/update-profile", authDoctor, updateProfile);
doctorRouter.post("/upload-image", authDoctor, upload.single('image'), uploadImage);
doctorRouter.post("/save-prescription", authDoctor, savePrescription);
doctorRouter.post("/save-transcript", authDoctor, saveTranscript);
doctorRouter.get("/appointment-for-ai/:appointmentId", authDoctor, getAppointmentForAi);

// Generic routes LAST (after specific routes)
doctorRouter.get("/list", doctorList);
doctorRouter.post("/login", loginDoctor);
doctorRouter.get("/debug/all-doctors", async (req, res) => {
  try {
    const doctors = await doctorModel.find({}).select("_id name email");
    console.log("All doctors in database:", doctors);
    res.json({ success: true, doctors, count: doctors.length });
  } catch (error) {
    console.log("Error fetching doctors:", error);
    res.json({ success: false, message: error.message });
  }
});
doctorRouter.get("/:docId", getDoctorById);


export default doctorRouter;
