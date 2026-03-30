import os
import json
import google.generativeai as genai
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from pinecone import Pinecone
from sentence_transformers import SentenceTransformer

app = FastAPI(title="Doctor Sahab AI CDSS (Advanced)")

# --- CORS ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- CONFIG ---
GEMINI_API_KEY = "AIzaSyAuiiAnhwcVaXMC2gT7UXGgal3XwIdVLMc"
genai.configure(api_key=GEMINI_API_KEY)
model = genai.GenerativeModel("gemini-2.5-flash")

# Pinecone
PINECONE_KEY = os.environ.get("PINECONE_API_KEY", "pcsk_259jek_5zQmGq5MNWJ2qU5T4dsmdrBv4YhxEF4h4GfmRMj2VRMYfupLn3pnhG65rc5hsmB")
pc = Pinecone(api_key=PINECONE_KEY)

try:
    index = pc.Index("medical-books-index")
except Exception as e:
    print("Pinecone error:", e)
    index = None

embed_model = SentenceTransformer('all-MiniLM-L6-v2')

# --- MODELS ---
class AnalyzeRequest(BaseModel):
    appointmentId: Optional[str] = None
    zoomTranscript: Optional[str] = None
    patientAiTalk: Optional[str] = None
    patientData: Optional[dict] = None

class ChatRequest(BaseModel):
    message: str
    mode: str
    appointmentId: Optional[str] = None
    chatHistory: Optional[List[dict]] = None

class PrescriptionRequest(BaseModel):
    appointmentId: str
    chatHistory: List[dict]
    patientData: Optional[dict] = None
    diagnosis: Optional[str] = None

# --- RAG ---
def get_medical_context(query: str):
    if not query or not index:
        return ""
    try:
        vec = embed_model.encode(query).tolist()
        results = index.query(vector=vec, top_k=3, include_metadata=True)
        return "\n".join([r['metadata']['text'] for r in results['matches']])
    except Exception as e:
        print("RAG error:", e)
        return ""

# --- SAFE JSON ---
def safe_json_parse(text):
    try:
        start = text.find("{")
        end = text.rfind("}") + 1
        return json.loads(text[start:end])
    except:
        return None

def fallback_response():
    return {
        "success": True,
        "predictions": [],
        "assistantGreeting": "Insufficient clinical data. Please provide more details."
    }

# --- GEMINI CALL ---
def gemini_chat(prompt):
    try:
        response = model.generate_content(
            prompt,
            generation_config={
                "temperature": 0.2,
                "top_p": 0.8
            }
        )
        return response.text
    except Exception as e:
        print("Gemini error:", e)
        return ""

# --- CLINICAL PROMPT ---
def build_clinical_prompt(context, rag=""):
    return f"""
You are Doctor Sahab AI, a Clinical Decision Support System (CDSS).

STRICT RULES:
- Only use provided data
- Do NOT hallucinate
- If unsure → say "Insufficient data"
- Provide differential diagnosis only

SAFETY RULES:
- Do NOT give final diagnosis
- Avoid unsafe medical advice

CLINICAL DATA:
{context}

MEDICAL REFERENCE:
{rag if rag else "None"}

TASK:
1. Identify top 3 possible diseases
2. Assign realistic probability
3. Map ICD-10 code
4. Assign risk level (Low / Medium / High)
5. Provide clinical reasoning

RETURN STRICT JSON:
{{
  "predictions": [
    {{
      "id": 1,
      "disease": "",
      "icd10": "",
      "probability": 0,
      "riskLevel": "Low/Medium/High",
      "symptomsMatch": [],
      "justification": ""
    }}
  ],
  "assistantGreeting": ""
}}
"""

# --- ANALYZE ---
@app.post("/api/doctor/analyze-diagnosis")
async def analyze(request: AnalyzeRequest):

    context = []

    if request.patientData:
        context.append(f"Patient: {request.patientData}")

    if request.patientAiTalk:
        context.append(f"AI Talk: {request.patientAiTalk}")

    if request.zoomTranscript:
        context.append(f"Transcript: {request.zoomTranscript}")

    rag = get_medical_context(request.zoomTranscript or request.patientAiTalk or "")

    prompt = build_clinical_prompt("\n".join(context), rag)

    try:
        reply = gemini_chat(prompt)
        data = safe_json_parse(reply)

        if not data:
            return fallback_response()

        return {"success": True, **data}

    except Exception as e:
        print("Analyze error:", e)
        return fallback_response()

# --- CHAT ---
@app.post("/api/doctor/chat-diagnosis")
async def chat(request: ChatRequest):

    history = ""
    if request.chatHistory:
        history = "\n".join([m["text"] for m in request.chatHistory[-5:]])

    prompt = f"""
You are Doctor Sahab AI, a clinical assistant.

RULES:
- Be accurate
- No hallucination
- If unsure say clearly

CONTEXT:
{history}

Doctor:
{request.message}
"""

    try:
        reply = gemini_chat(prompt)
        return {"success": True, "reply": reply}
    except Exception as e:
        print("Chat error:", e)
        return {"success": False, "message": "AI busy"}

# --- PRESCRIPTION ---
@app.post("/api/doctor/generate-prescription")
async def prescription(request: PrescriptionRequest):

    patient = request.patientData or {}

    prompt = f"""
Generate a safe medical prescription.

RULES:
- Only include discussed medicines
- Do NOT invent drugs
- Use standard dosages

Patient:
{patient}

Chat:
{request.chatHistory}

RETURN JSON:
{{
  "patientName": "",
  "diagnosis": "",
  "medicines": [
    {{
      "name": "",
      "dosage": "",
      "frequency": "",
      "duration": ""
    }}
  ],
  "advice": "",
  "followUp": ""
}}
"""

    try:
        reply = gemini_chat(prompt)
        data = safe_json_parse(reply)

        if not data:
            return {"success": False, "message": "Parsing failed"}

        return {"success": True, "prescription": data}

    except Exception as e:
        print("Prescription error:", e)
        return {"success": False, "message": "Failed"}

# --- HEALTH ---
@app.get("/health")
async def health():
    return {"status": "ok", "model": "gemini-advanced", "features": ["RAG", "ICD10", "Risk Scoring"]}

# --- RUN ---
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)