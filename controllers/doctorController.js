// import { JsonWebTokenError }   from "jsonwebtoken"
import axios from 'axios';
import bcrypt from "bcrypt";
import { v2 as cloudinary } from "cloudinary";
import jwt from "jsonwebtoken";
import appointmentModel from "../models/appointmentModel.js";
import doctorModel from "../models/doctorModel.js";

const changeAvailability = async (req, res) => {
  try {
    const docId = req.docId;

    const docData = await doctorModel.findById(docId);
    await doctorModel.findByIdAndUpdate(docId, {
      available: !docData.available,
    });
    res.json({ success: true, message: "availability Cahnged" });
  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};

const doctorList = async (req, res) => {
  try {
    const doctors = await doctorModel.find({}).select(["-password", "-email"]);
    res.json({ success: true, doctors });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const getDoctorById = async (req, res) => {
  try {
    const { docId } = req.params;
    const doctor = await doctorModel
      .findById(docId)
      .select(["-password", "-email"]);

    if (!doctor) {
      return res.json({ success: false, message: "Doctor not found" });
    }

    res.json({ success: true, doctor });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const loginDoctor = async (req, res) => {
  try {
    const { email, password } = req.body;
    const doctor = await doctorModel.findOne({ email });

    if (!doctor) {
      return res.json({ success: false, message: "invalid credentials" });
    }

    const isMatch = await bcrypt.compare(password, doctor.password);
    console.log("matched");

    if (isMatch) {
      const token = jwt.sign({ id: doctor._id }, process.env.JWT_SECRET);

      res.json({ success: true, token });
    } else {
      res.json({ success: false, message: "invalid credentials" });
    }
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const appointmentsDoctor = async (req, res) => {
  try {
    const docId = req.docId;
    const appointments = await appointmentModel.find({ docId });

    if (!appointments || appointments.length === 0) {
      return res.json({ success: false, message: "No appointments found" });
    }

    res.json({ success: true, appointments });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const appointmentComplete = async (req, res) => {
  try {
    const docId = req.docId;
    const { appointmentId } = req.body;

    const appointmentData = await appointmentModel.findById(appointmentId);

    if (appointmentData && appointmentData.docId == docId) {
      await appointmentModel.findByIdAndUpdate(appointmentId, {
        iscompleted: true,
      });
      return res.json({ success: true, message: "Appointment Completed" });
    } else {
      return res.json({ success: false, message: "Mark failed" });
    }
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const appointmentCancel = async (req, res) => {
  try {
    const docId = req.docId;
    const { appointmentId } = req.body;

    const appointmentData = await appointmentModel.findById(appointmentId);

    if (appointmentData && appointmentData.docId == docId) {
      await appointmentModel.findByIdAndUpdate(appointmentId, {
        cancelled: true,
      });
      return res.json({ success: true, message: "Appointment Cancelled" });
    } else {
      return res.json({ success: false, message: "Cancellation failed" });
    }
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const doctorDashboard = async (req, res) => {
  try {
    const docId = req.docId;
    if (!docId) {
      return res.json({ success: false, message: "Doctor ID missing" });
    }

    const now = new Date();

    const allAppointments = await appointmentModel.find({ docId });

    // ✅ Filter only upcoming (date + time)
    const appointments = allAppointments.filter((item) => {
      const appointmentDateTime = new Date(
        `${item.slotDate} ${item.slotTime}`
      );
      return (
        appointmentDateTime >= now &&
        !item.cancelled &&
        !item.iscompleted
      );
    });

    // ✅ Sort by nearest time first
    appointments.sort(
      (a, b) =>
        new Date(`${a.slotDate} ${a.slotTime}`) -
        new Date(`${b.slotDate} ${b.slotTime}`)
    );

    // Analytics & Weekly Earnings
    const daysArr = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let earnings = 0; // Will now be 'This Month'
    let lastMonthEarnings = 0;
    let pendingEarnings = 0;
    let completed = 0;
    let cancelled = 0;
    let weeklyEarnings = [0, 0, 0, 0, 0, 0, 0];

    allAppointments.forEach((item) => {
      // Check if appointment is for today to calculate daily stats
      const apptDate = new Date(item.slotDate);
      if (!isNaN(apptDate.getTime()) &&
        apptDate.getDate() === now.getDate() &&
        apptDate.getMonth() === now.getMonth() &&
        apptDate.getFullYear() === now.getFullYear()) {
        if (item.iscompleted) completed++;
        if (item.cancelled) cancelled++;
      }

      if (item.payment) {
        // Fallback or precise parsed date
        const appointmentDateTime = new Date(`${item.slotDate} ${item.slotTime}`);
        if (!isNaN(appointmentDateTime.getTime())) {
          const day = appointmentDateTime.getDay();
          weeklyEarnings[day] += item.amount || 0;

          // Track this month's earnings
          if (appointmentDateTime.getMonth() === now.getMonth() && appointmentDateTime.getFullYear() === now.getFullYear()) {
            earnings += item.amount || 0;
          } else {
            // Track last month's earnings
            let prevMonth = now.getMonth() - 1;
            let prevYear = now.getFullYear();
            if (prevMonth < 0) {
              prevMonth = 11;
              prevYear--;
            }
            if (appointmentDateTime.getMonth() === prevMonth && appointmentDateTime.getFullYear() === prevYear) {
              lastMonthEarnings += item.amount || 0;
            }
          }
        } else {
          // If unparseable, just add to this month as falback
          earnings += item.amount || 0;
        }
      } else if (item.iscompleted && !item.payment) {
        pendingEarnings += item.amount || 0;
      }
    });

    let trend = "0%";
    if (lastMonthEarnings === 0 && earnings > 0) {
      trend = "+100%";
    } else if (lastMonthEarnings > 0) {
      const diff = earnings - lastMonthEarnings;
      const trendPercent = Math.round((diff / lastMonthEarnings) * 100);
      trend = trendPercent > 0 ? `+${trendPercent}%` : `${trendPercent}%`;
    }

    const maxEarnings = Math.max(...weeklyEarnings, 0);
    const peakDayIndex = weeklyEarnings.indexOf(maxEarnings);
    const peakDay = maxEarnings > 0 ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][peakDayIndex] : "None";

    const patients = [
      ...new Set(appointments.map((a) => a.userId.toString())),
    ];

    const dashData = {
      earnings,
      pendingEarnings, // Required for UI badge
      trend, // Export dynamic trend
      appointments: appointments.length,
      patients: patients.length,
      latestAppointments: appointments.slice(0, 5),
      completed,
      cancelled,
      weeklyEarnings,
      peakDay,
      analytics: {
        labels: daysArr,
        earnings: weeklyEarnings
      }
    };

    console.log("🟩 Sending dashboard data");
    res.json({ success: true, dashData });
  } catch (error) {
    console.log("❌ doctorDashboard Error:", error);
    res.json({ success: false, message: error.message });
  }
};

const doctorProfile = async (req, res) => {
  try {
    const docId = req.docId;
    console.log("📋 Fetching profile for docId:", docId);
    console.log(typeof docId);
    console.log("📍 Connected to DB:", doctorModel.db.name);
    if (!docId) {
      return res.json({ success: false, message: "Doctor ID not found in token" });
    }

    const profileData = await doctorModel.findById(docId).select("-password");
    console.log("✅ Doctor profile found:", profileData ? "YES" : "NO");
    console.log("Profile data:", profileData);

    if (!profileData) {
      console.log("⚠️ Doctor not found with ID:", docId);
    }

    res.json({ success: true, profileData });
  } catch (error) {
    console.log("❌ Error fetching profile:", error);
    res.json({ success: false, message: error.message });
  }
};

const updateProfile = async (req, res) => {
  try {
    const docId = req.docId;
    const { fees, address, available, about, image, experience, degree, speciality } = req.body;

    await doctorModel.findByIdAndUpdate(docId, { fees, address, available, about, image, experience, degree, speciality });

    res.json({ success: true, message: "Profile Updated" });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const uploadImage = async (req, res) => {
  try {
    const imageFile = req.file;

    if (!imageFile) {
      return res.json({ success: false, message: "No image file provided" });
    }

    const base64Image = `data:${imageFile.mimetype};base64,${imageFile.buffer.toString("base64")}`;
    const imageUpload = await cloudinary.uploader.upload(base64Image, {
      resource_type: "image",
      folder: "doctor_sahab",
    });

    const imageUrl = imageUpload.secure_url;

    res.json({ success: true, imageUrl, message: "Image uploaded successfully" });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const zoomCallback = async (req, res) => {
  try {
    const { code, state } = req.query; // 'state' is the docId passed from frontend
    console.log("📥 ZOOM CALLBACK HIT!");
    console.log("QUERY:", req.query);
    if (!code) {
      return res.status(400).send("Missing code");
    }

    // 🔥 TEMP FIX (replace later)
    const doctorId = req.query.state || "YOUR_TEST_DOCTOR_ID";
    const response = await axios.post('https://zoom.us/oauth/token', null, {
      params: {
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: process.env.ZOOM_REDIRECT_URL
      },
      headers: {
        Authorization: `Basic ${Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    // Save tokens to DOCTOR model (not appointment)
    await doctorModel.findByIdAndUpdate(state, {
      zoomToken: response.data.access_token,
      zoomRefreshToken: response.data.refresh_token
    });

    res.send("<body style='font-family:sans-serif;text-align:center;padding:50px;'><h1 style='color:#6C5CE7'>Zoom Connected!</h1><p>You can now return to the app.</p></body>");
  } catch (error) {
    console.error("Zoom Callback Error:", error.response?.data || error.message);
    res.status(500).send("Failed to link Zoom account.");
  }
};

const refreshZoomToken = async (doctor) => {
  try {
    const response = await axios.post(
      'https://zoom.us/oauth/token',
      null,
      {
        params: {
          grant_type: 'refresh_token',
          refresh_token: doctor.zoomRefreshToken
        },
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`
          ).toString('base64')}`,
        }
      }
    );

    // update tokens in DB
    doctor.zoomToken = response.data.access_token;
    doctor.zoomRefreshToken = response.data.refresh_token;
    await doctor.save();

    return doctor.zoomToken;

  } catch (error) {
    console.error("❌ Refresh Token Error:", error.response?.data || error.message);
    throw new Error("Re-authentication required");
  }
};

// 2. CREATE MEETING & SAVE TO APPOINTMENT
const createZoomMeeting = async (req, res) => {
  try {
    const { appointmentId } = req.body;
    const docId = req.docId;

    const doctor = await doctorModel.findById(docId);
    if (!doctor.zoomToken) {
      return res.json({ success: false, message: "Please connect Zoom first" });
    }

    let meeting;

    try {
      // 🔹 First try with existing token
      meeting = await axios.post(
        'https://api.zoom.us/v2/users/me/meetings',
        {
          topic: "Consultation",
          type: 2,
          start_time: new Date().toISOString(),
          duration: 30,
          settings: { host_video: true, participant_video: true }
        },
        {
          headers: { Authorization: `Bearer ${doctor.zoomToken}` }
        }
      );

    } catch (error) {

      // 🔥 If token expired → refresh
      if (error.response?.data?.code === 124) {
        console.log("🔄 Token expired, refreshing...");

        const newToken = await refreshZoomToken(doctor);

        // retry request
        meeting = await axios.post(
          'https://api.zoom.us/v2/users/me/meetings',
          {
            topic: "Consultation",
            type: 2,
            start_time: new Date().toISOString(),
            duration: 30,
            settings: { host_video: true, participant_video: true }
          },
          {
            headers: { Authorization: `Bearer ${newToken}` }
          }
        );

      } else {
        throw error;
      }
    }

    const joinUrl = meeting.data.join_url;

    await appointmentModel.findByIdAndUpdate(appointmentId, {
      zoomMeetingUrl: joinUrl
    });

    res.json({ success: true, joinUrl });

  } catch (error) {
    console.error("Zoom API Error:", error.response?.data || error.message);
    res.json({ success: false, message: "Zoom error, please reconnect" });
  }
};

// Save prescription to appointment
const savePrescription = async (req, res) => {
  try {
    const docId = req.docId;
    const { appointmentId, prescription } = req.body;

    const appointment = await appointmentModel.findById(appointmentId);
    if (!appointment || appointment.docId !== docId) {
      return res.json({ success: false, message: "Appointment not found or unauthorized" });
    }

    await appointmentModel.findByIdAndUpdate(appointmentId, { prescription });
    res.json({ success: true, message: "Prescription saved successfully" });
  } catch (error) {
    console.error("Save Prescription Error:", error);
    res.json({ success: false, message: error.message });
  }
};

// Save transcript to appointment
const saveTranscript = async (req, res) => {
  try {
    const docId = req.docId;
    const { appointmentId, transcript } = req.body;

    const appointment = await appointmentModel.findById(appointmentId);
    if (!appointment || appointment.docId !== docId) {
      return res.json({ success: false, message: "Appointment not found or unauthorized" });
    }

    await appointmentModel.findByIdAndUpdate(appointmentId, { transcript });
    res.json({ success: true, message: "Transcript saved successfully" });
  } catch (error) {
    console.error("Save Transcript Error:", error);
    res.json({ success: false, message: error.message });
  }
};

// Get appointment data for AI analysis (includes transcript, patient data)
const getAppointmentForAi = async (req, res) => {
  try {
    const docId = req.docId;
    const { appointmentId } = req.params;

    const appointment = await appointmentModel.findById(appointmentId);
    if (!appointment || appointment.docId !== docId) {
      return res.json({ success: false, message: "Appointment not found or unauthorized" });
    }

    // Try to fetch Zoom transcript if we have a meeting URL but no transcript yet
    let transcript = appointment.transcript || "";
    if (!transcript && appointment.zoomMeetingUrl) {
      try {
        const doctor = await doctorModel.findById(docId);
        if (doctor.zoomToken) {
          // Extract meeting ID from URL
          const meetingIdMatch = appointment.zoomMeetingUrl.match(/\/j\/(\d+)/);
          if (meetingIdMatch) {
            const meetingId = meetingIdMatch[1];
            try {
              const transcriptResp = await axios.get(
                `https://api.zoom.us/v2/meetings/${meetingId}/recordings`,
                { headers: { Authorization: `Bearer ${doctor.zoomToken}` } }
              );
              // Look for transcript files
              const recordings = transcriptResp.data.recording_files || [];
              const transcriptFile = recordings.find(r => r.recording_type === 'audio_transcript');
              if (transcriptFile && transcriptFile.download_url) {
                const tResp = await axios.get(transcriptFile.download_url + `?access_token=${doctor.zoomToken}`);
                transcript = typeof tResp.data === 'string' ? tResp.data : JSON.stringify(tResp.data);
                // Save it
                await appointmentModel.findByIdAndUpdate(appointmentId, { transcript });
              }
            } catch (zoomErr) {
              console.log("Zoom transcript fetch failed (meeting may still be processing):", zoomErr.message);
            }
          }
        }
      } catch (err) {
        console.log("Zoom transcript retrieval error:", err.message);
      }
    }

    res.json({
      success: true,
      appointmentData: {
        _id: appointment._id,
        userData: appointment.userData,
        transcript: transcript,
        prescription: appointment.prescription,
        zoomMeetingUrl: appointment.zoomMeetingUrl,
        slotDate: appointment.slotDate,
        slotTime: appointment.slotTime
      }
    });
  } catch (error) {
    console.error("Get Appointment for AI Error:", error);
    res.json({ success: false, message: error.message });
  }
};

export {
  appointmentCancel, appointmentComplete, appointmentsDoctor, changeAvailability,
  createZoomMeeting, doctorDashboard, doctorList, doctorProfile, getDoctorById,
  getAppointmentForAi, loginDoctor, savePrescription, saveTranscript,
  updateProfile, uploadImage, zoomCallback
};
