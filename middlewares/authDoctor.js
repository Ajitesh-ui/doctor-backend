import jwt from "jsonwebtoken";

const authDoctor = (req, res, next) => {
  try {
    // Extract token from Authorization header (Bearer <token>) or dtoken header (legacy)
    let dToken = req.headers.authorization?.split(' ')[1] || req.headers.dtoken;

    if (!dToken) {
        console.log('❌ No token in headers');
      return res.json({ success: false, message: "Not authorized, login again" });
    }
    
    const token_decode = jwt.verify(dToken, process.env.JWT_SECRET);
    req.docId = token_decode.id; 
    console.log('✅ Decoded token, Doctor ID:', token_decode.id);
    next();
  } catch (error) {
    console.log('authDoctor error:', error);
    res.json({ success: false, message: error.message });
  }
};

export default authDoctor;
