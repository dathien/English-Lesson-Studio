import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import {WebSocketServer, type WebSocket} from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(apiVersion?: string) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? {apiVersion} : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Tính năng hỗ trợ trực tuyến hiện chưa sẵn sàng. Bạn vẫn có thể soạn bài và trình chiếu bình thường.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Hệ thống hỗ trợ trực tuyến đang bận. Vui lòng thử lại sau ít phút hoặc tiếp tục chỉnh sửa thủ công.',
    };
  }
  return {
    status: 502,
    message: 'Hiện chưa thể kết nối tính năng hỗ trợ trực tuyến. Vui lòng thử lại sau.',
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({limit: '25mb'}));

  // Health & AI availability check (never exposes API key)
  app.get('/api/ai/status', (_req, res) => {
    const client = getGeminiClient();
    res.json({
      configured: Boolean(client),
      model: MODEL_NAME,
    });
  });

  // Optional external service status check (Offline-First, Connection-Later — never exposes secrets)
  app.get('/api/services/status', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiClient());
    const azureConfigured = Boolean(
      process.env.AZURE_SPEECH_KEY?.trim() && process.env.AZURE_SPEECH_REGION?.trim(),
    );
    const azureEnabledOnServer =
      process.env.AZURE_SPEECH_ENABLED === 'true' && azureConfigured;
    res.json({
      ok: true,
      geminiConfigured,
      azureConfigured,
      azureEnabledOnServer,
    });
  });

  // OCR & Vision structural analysis for scanned PDFs and photos
  app.post('/api/ai/ocr-images', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Chức năng nhận diện chữ tự động từ ảnh hiện chưa khả dụng. Bạn vẫn có thể chèn ảnh gốc vào slide hoặc nhập nội dung trực tiếp.',
      });
      return;
    }

    try {
      const {images, grade, skillHint} = req.body as {
        images?: Array<{mimeType: string; data: string; name?: string}>;
        grade?: number;
        skillHint?: string;
      };

      if (!Array.isArray(images) || images.length === 0) {
        res.status(400).json({ok: false, error: 'Vui lòng gửi ít nhất một hình ảnh hợp lệ.'});
        return;
      }

      const imageParts = images.slice(0, 8).map((img) => ({
        inlineData: {
          mimeType: img.mimeType || 'image/jpeg',
          data: img.data,
        },
      }));

      const levelText =
        typeof grade === 'number'
          ? grade <= 5
            ? `Tiểu học (Lớp ${grade})`
            : grade <= 9
              ? `THCS (Lớp ${grade})`
              : `THPT (Lớp ${grade})`
          : 'Lớp 1–12 (tự nhận diện nếu có căn cứ rõ)';

      const prompt = `Bạn là chuyên gia số hóa đề và tài liệu Tiếng Anh phổ thông Việt Nam (Lớp 1–12: Tiểu học, THCS, THPT theo Chương trình GDPT 2018; gợi ý ban đầu: ${levelText}).
Hãy trích xuất CHÍNH XÁC nội dung từ các hình ảnh tài liệu đính kèm thành JSON có cấu trúc.

QUY TẮC BẮT BUỘC:
1. KHÔNG tự ý sửa đổi, viết lại hay cắt bỏ nội dung tài liệu gốc. Giữ nguyên văn đoạn đọc hiểu và số thứ tự câu hỏi gốc.
2. Với bài phát âm hoặc ngữ âm có chữ cái/nhóm chữ cái được gạch chân trong ảnh, BẮT BUỘC bọc đúng phần gạch chân bằng thẻ <u>...</u> (ví dụ: cook<u>ed</u>, play<u>ed</u>). Không được tự ý đổi vị trí gạch chân.
3. Giữ liên kết câu hỏi chùm với bài đọc hoặc đoạn transcript đi kèm.
4. KHÔNG tự bịa thêm câu hỏi và KHÔNG tự tạo transcript nếu tài liệu ảnh không có transcript (trả transcript = "").
5. Nhận diện khối lớp trung thực:
   - Nếu trong tài liệu có căn cứ rõ ràng về lớp (ví dụ "Tiếng Anh 4", "Grade 7", "Global Success 10", "Lớp 8"...), đặt detectedGrade = số lớp (1..12), detectedLevel = "primary" | "secondary" | "high_school", và nêu rõ bằng chứng trong gradeEvidence.
   - Nếu KHÔNG đủ căn cứ xác định lớp, BẮT BUỘC đặt detectedGrade = 0 (không đoán mò), detectedLevel = "unknown" (hoặc cấp học nếu có bằng chứng rõ ràng về cấp), và ghi rõ lý do trong gradeEvidence.
6. Nếu chữ mờ hoặc chưa có đáp án trong tài liệu, đặt uncertain = true cho câu hỏi đó. Gợi ý kỹ năng ưu tiên: ${skillHint || 'tự nhận diện'}.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [...imageParts, {text: prompt}],
        },
        config: {
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['title', 'detectedGrade', 'detectedLevel', 'gradeEvidence', 'detectedSkill', 'questions'],
            properties: {
              title: {type: Type.STRING},
              instructions: {type: Type.STRING},
              detectedGrade: {type: Type.INTEGER},
              detectedLevel: {type: Type.STRING},
              gradeEvidence: {type: Type.STRING},
              detectedSkill: {type: Type.STRING},
              detectedActivityType: {type: Type.STRING},
              passages: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {type: Type.STRING},
                    paragraphs: {type: Type.ARRAY, items: {type: Type.STRING}},
                  },
                },
              },
              transcript: {type: Type.STRING},
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    number: {type: Type.INTEGER},
                    type: {type: Type.STRING},
                    prompt: {type: Type.STRING},
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: {type: Type.STRING},
                          text: {type: Type.STRING},
                        },
                      },
                    },
                    correctAnswer: {type: Type.STRING},
                    explanation: {type: Type.STRING},
                    passageIndex: {type: Type.INTEGER},
                    uncertain: {type: Type.BOOLEAN},
                  },
                },
              },
              warnings: {type: Type.ARRAY, items: {type: Type.STRING}},
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ok: true, data: parsed});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Optional AI structural refinement for extracted raw text (DOCX/PDF/Pasted)
  app.post('/api/ai/analyze-document', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Tính năng phân tích nâng cao hiện chưa khả dụng. Hệ thống đã tự động phân tích cấu trúc tài liệu trên thiết bị.',
      });
      return;
    }

    try {
      const {rawText, grade, skillHint} = req.body as {
        rawText?: string;
        grade?: number;
        skillHint?: string;
      };

      if (!rawText || rawText.trim().length < 20) {
        res.status(400).json({ok: false, error: 'Nội dung văn bản quá ngắn để phân tích.'});
        return;
      }

      const levelText =
        typeof grade === 'number'
          ? grade <= 5
            ? `Tiểu học (Lớp ${grade})`
            : grade <= 9
              ? `THCS (Lớp ${grade})`
              : `THPT (Lớp ${grade})`
          : 'Lớp 1–12 (tự nhận diện nếu có căn cứ rõ)';

      const prompt = `Phân tích tài liệu Tiếng Anh phổ thông Việt Nam (${levelText}, kỹ năng gợi ý: ${skillHint || 'tự động'}) thành cấu trúc bài giảng JSON.
QUY TẮC BẮT BUỘC:
- KHÔNG tự ý thay đổi hay viết lại nội dung văn bản gốc.
- Giữ nguyên thẻ <u>...</u> nếu có trong văn bản gốc (đặc biệt với bài phát âm).
- Giữ nguyên đoạn văn đọc hiểu và số thứ tự câu hỏi.
- KHÔNG tự tạo transcript nếu tài liệu gốc không có transcript (trả transcript = "").
- Nhận diện khối lớp trung thực: chỉ trả detectedGrade (1..12) khi văn bản có căn cứ rõ ràng (nêu trong gradeEvidence). Nếu không đủ căn cứ xác định lớp, đặt detectedGrade = 0 và detectedLevel = "unknown".
- Phân loại đúng dạng câu hỏi: mcq, true_false, gap_fill, matching, ordering, word_order, error_correction, transformation, short_answer, pronunciation_underlined.
- Không biến câu tự luận, nối cặp, sắp xếp hoặc điền từ thành trắc nghiệm.
- Đánh dấu uncertain = true nếu đáp án chưa có trong tài liệu gốc.

VĂN BẢN GỐC:
${rawText.slice(0, 18000)}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['title', 'detectedGrade', 'detectedLevel', 'gradeEvidence', 'detectedSkill', 'questions'],
            properties: {
              title: {type: Type.STRING},
              instructions: {type: Type.STRING},
              detectedGrade: {type: Type.INTEGER},
              detectedLevel: {type: Type.STRING},
              gradeEvidence: {type: Type.STRING},
              detectedSkill: {type: Type.STRING},
              detectedActivityType: {type: Type.STRING},
              passages: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {type: Type.STRING},
                    paragraphs: {type: Type.ARRAY, items: {type: Type.STRING}},
                  },
                },
              },
              transcript: {type: Type.STRING},
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    number: {type: Type.INTEGER},
                    type: {type: Type.STRING},
                    prompt: {type: Type.STRING},
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: {type: Type.STRING},
                          text: {type: Type.STRING},
                        },
                      },
                    },
                    correctAnswer: {type: Type.STRING},
                    explanation: {type: Type.STRING},
                    passageIndex: {type: Type.INTEGER},
                    uncertain: {type: Type.BOOLEAN},
                  },
                },
              },
              warnings: {type: Type.ARRAY, items: {type: Type.STRING}},
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ok: true, data: parsed});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Generate Listening questions from a teacher-provided transcript
  app.post('/api/ai/generate-listening-questions', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Dịch vụ AI hiện không khả dụng (ngoại tuyến hoặc chưa cấu hình). Giáo viên có thể tự thêm câu hỏi trực tiếp trong trình biên tập.',
      });
      return;
    }

    try {
      const {transcript, grade, questionType, count} = req.body as {
        transcript?: string;
        grade?: number;
        questionType?: string;
        count?: number;
      };

      if (!transcript || transcript.trim().length < 30) {
        res.status(400).json({ok: false, error: 'Transcript cần tối thiểu 30 ký tự để tạo câu hỏi.'});
        return;
      }

      const safeCount = Math.min(Math.max(Number(count || 4), 1), 10);
      const prompt = `Dựa HOÀN TOÀN vào đoạn transcript Tiếng Anh sau (Lớp ${grade || 10}), hãy tạo ${safeCount} câu hỏi Listening dạng "${questionType || 'mcq'}".
Mỗi câu hỏi phải có đáp án chính xác và lời giải thích ngắn bằng tiếng Việt trích dẫn chứng cứ từ transcript.

TRANSCRIPT:
${transcript.slice(0, 10000)}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    number: {type: Type.INTEGER},
                    type: {type: Type.STRING},
                    prompt: {type: Type.STRING},
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: {type: Type.STRING},
                          text: {type: Type.STRING},
                        },
                      },
                    },
                    correctAnswer: {type: Type.STRING},
                    explanation: {type: Type.STRING},
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"questions":[]}').trim());
      res.json({ok: true, questions: parsed.questions || []});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Writing feedback: grammar, vocabulary, structure suggestions (NEVER writes full essay for student)
  app.post('/api/ai/writing-feedback', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Dịch vụ AI nhận xét bài viết hiện không khả dụng. Giáo viên có thể nhập nhận xét và chấm theo bảng tiêu chí bên dưới.',
      });
      return;
    }

    try {
      const {promptText, studentText, grade} = req.body as {
        promptText?: string;
        studentText?: string;
        grade?: number;
      };

      if (!studentText || studentText.trim().split(/\s+/).length < 10) {
        res.status(400).json({ok: false, error: 'Bài viết cần tối thiểu 10 từ để nhận xét.'});
        return;
      }

      const gradeNum = Number(grade || 10);
      const levelName = gradeNum <= 5 ? 'Tiểu học' : gradeNum <= 9 ? 'THCS' : 'THPT';
      const systemInstruction = `Bạn là trợ lý chấm bài viết Tiếng Anh ${levelName} lớp ${gradeNum} theo Chương trình GDPT 2018.
NGUYÊN TẮC BẮT BUỘC:
- KHÔNG BAO GIỜ viết lại toàn bộ bài văn thay cho học sinh.
- Chỉ chỉ ra điểm mạnh, lỗi ngữ pháp cụ thể, gợi ý nâng cấp từ vựng phù hợp lứa tuổi lớp ${gradeNum}, nhận xét bố cục/mạch lạc và 2-3 hướng cải thiện để học sinh tự sửa.
- Phản hồi rõ ràng bằng tiếng Việt kết hợp ví dụ sửa từng cụm/câu ngắn bằng tiếng Anh.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `ĐỀ BÀI:\n${promptText || 'Writing Task'}\n\nBÀI LÀM CỦA HỌC SINH:\n${studentText.slice(0, 8000)}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {type: Type.STRING},
              strengths: {type: Type.ARRAY, items: {type: Type.STRING}},
              grammarIssues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    original: {type: Type.STRING},
                    suggestion: {type: Type.STRING},
                    reason: {type: Type.STRING},
                  },
                },
              },
              vocabularySuggestions: {type: Type.ARRAY, items: {type: Type.STRING}},
              structureAdvice: {type: Type.ARRAY, items: {type: Type.STRING}},
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ok: true, feedback: parsed});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Real Text-to-Speech generation returning audio/wav using gemini-3.8-flash-lite-tts
  app.post('/api/ai/tts', async (req, res) => {
    const ai = getGeminiClient('v1beta');
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Hiện chưa thể tạo tệp giọng đọc WAV trực tuyến. Bạn có thể nghe trực tiếp bằng giọng đọc sẵn có trên thiết bị.',
      });
      return;
    }

    try {
      const {text, accent} = req.body as {
        text?: string;
        accent?: 'en-GB' | 'en-US';
      };

      if (!text || text.trim().length < 5) {
        res.status(400).json({ok: false, error: 'Nội dung transcript cần tối thiểu 5 ký tự để tạo giọng đọc.'});
        return;
      }

      const isBritish = accent !== 'en-US';
      const voiceName = isBritish ? 'Kore' : 'Puck';
      const accentInstruction = isBritish
        ? 'Read the following English classroom listening passage clearly with a natural British English accent at a steady, easy-to-follow pace:'
        : 'Read the following English classroom listening passage clearly with a natural American English accent at a steady, easy-to-follow pace:';

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${accentInstruction}\n\n${text.trim().slice(0, 4000)}`,
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {voiceName},
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          ok: false,
          error: 'Máy chủ TTS không trả về dữ liệu âm thanh. Bạn vẫn có thể phát trực tiếp bằng giọng đọc tổng hợp trình duyệt.',
        });
        return;
      }

      const mimeType = inlineData?.mimeType || 'audio/wav';
      res.json({
        ok: true,
        mimeType,
        dataUrl: `data:${mimeType};base64,${base64Audio}`,
        accent: isBritish ? 'en-GB' : 'en-US',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Optional AI exam item generation strictly aligned to a Matrix & Specification row
  app.post('/api/ai/generate-exam-items', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Tính năng gợi ý câu hỏi tự động hiện chưa khả dụng. Giáo viên vẫn có thể lấy câu hỏi từ Ngân hàng câu hỏi hoặc soạn thủ công.',
      });
      return;
    }

    try {
      const {grade, topic, skill, format, cognitiveLevel, learningOutcome, count} = req.body as {
        grade?: number;
        topic?: string;
        skill?: string;
        format?: string;
        cognitiveLevel?: string;
        learningOutcome?: string;
        count?: number;
      };

      const safeCount = Math.min(Math.max(Number(count || 3), 1), 8);
      const prompt = `Bạn là chuyên gia biên soạn đề kiểm tra Tiếng Anh THPT Việt Nam (Lớp ${grade || 10}, Chương trình GDPT 2018 & Công văn 7991/BGDĐT-GDTrH).
Hãy biên soạn ${safeCount} câu hỏi MỚI hoàn toàn bám sát đặc tả sau:
- Chủ đề / Phạm vi: ${topic || 'Tiếng Anh THPT'}
- Kỹ năng: ${skill || 'language'}
- Dạng câu hỏi: ${format || 'mcq'}
- Mức độ nhận thức: ${cognitiveLevel || 'comprehension'}
- Yêu cầu cần đạt: ${learningOutcome || 'Đánh giá đúng năng lực ngôn ngữ lớp học.'}

QUY TẮC BẮT BUỘC:
1. Mỗi câu trắc nghiệm (mcq) phải có đúng 4 phương án A, B, C, D rõ ràng, KHÔNG trùng lặp, chỉ có DUY NHẤT 1 đáp án đúng, KHÔNG dùng phương án phụ thuộc kiểu "Both A and B" hay "All of the above".
2. Nếu là câu ngữ âm/phát âm, đánh dấu phần gạch chân bằng <u>...</u>.
3. Cung cấp đáp án chính xác và giải thích ngắn gọn bằng tiếng Việt.
4. Nếu là bài đọc hoặc bài nghe, có thể kèm thêm một đoạn văn/transcript ngắn liên quan.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              stimulusTitle: {type: Type.STRING},
              stimulusText: {type: Type.STRING},
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: {type: Type.STRING},
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: {type: Type.STRING},
                          text: {type: Type.STRING},
                        },
                      },
                    },
                    correctAnswer: {type: Type.STRING},
                    acceptedAnswers: {type: Type.ARRAY, items: {type: Type.STRING}},
                    explanation: {type: Type.STRING},
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"questions":[]}').trim());
      res.json({ok: true, data: parsed});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // Hybrid AI Pronunciation Assessment (Server-side Gemini multimodal audio + optional Azure adapter)
  app.post('/api/ai/pronunciation-assess', async (req, res) => {
    try {
      const {audioBase64, mimeType, targetText, ipa, accent, mode, durationSec, allowAzureOptIn} =
        req.body as {
          audioBase64?: string;
          mimeType?: string;
          targetText?: string;
          ipa?: string;
          accent?: 'en-GB' | 'en-US';
          mode?: string;
          durationSec?: number;
          allowAzureOptIn?: boolean;
        };

      if (!audioBase64 || typeof audioBase64 !== 'string' || audioBase64.length < 100) {
        res.status(400).json({ok: false, error: 'Dữ liệu ghi âm không hợp lệ hoặc quá ngắn.'});
        return;
      }
      if (audioBase64.length > 12 * 1024 * 1024) {
        res.status(413).json({ok: false, error: 'Tệp ghi âm vượt quá giới hạn dung lượng cho phép.'});
        return;
      }
      if (!targetText || typeof targetText !== 'string' || !targetText.trim()) {
        res.status(400).json({ok: false, error: 'Thiếu nội dung mẫu để đối chiếu phát âm.'});
        return;
      }

      const cleanTarget = targetText.trim().slice(0, 1500);
      const safeAccent = accent === 'en-US' ? 'en-US' : 'en-GB';

      // Strictly Optional Admin-configured Azure Pronunciation Assessment Adapter
      // Only active when AZURE_SPEECH_ENABLED=true on server AND explicitly opted-in by admin
      const azureEnabled = process.env.AZURE_SPEECH_ENABLED === 'true';
      const azureKey = process.env.AZURE_SPEECH_KEY?.trim();
      const azureRegion = process.env.AZURE_SPEECH_REGION?.trim();
      if (azureEnabled && allowAzureOptIn === true && azureKey && azureRegion && (mimeType || '').includes('wav')) {
        try {
          const pronConfig = Buffer.from(
            JSON.stringify({
              ReferenceText: cleanTarget,
              GradingSystem: 'HundredMark',
              Granularity: 'Phoneme',
              Dimension: 'Comprehensive',
              EnableProsodyAssessment: true,
            }),
          ).toString('base64');
          const azureResp = await fetch(
            `https://${encodeURIComponent(azureRegion)}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${safeAccent}`,
            {
              method: 'POST',
              headers: {
                'Ocp-Apim-Subscription-Key': azureKey,
                'Content-Type': 'audio/wav',
                'Pronunciation-Assessment': pronConfig,
              },
              body: Buffer.from(audioBase64, 'base64'),
            },
          );
          if (azureResp.ok) {
            const az = (await azureResp.json()) as {
              DisplayText?: string;
              NBest?: Array<{
                PronunciationAssessment?: {
                  AccuracyScore?: number;
                  FluencyScore?: number;
                  CompletenessScore?: number;
                  ProsodyScore?: number;
                  PronScore?: number;
                };
                Words?: Array<{
                  Word?: string;
                  PronunciationAssessment?: {AccuracyScore?: number; ErrorType?: string};
                }>;
              }>;
            };
            const best = az.NBest?.[0];
            if (best?.PronunciationAssessment) {
              const pa = best.PronunciationAssessment;
              res.json({
                ok: true,
                provider: 'azure',
                data: {
                  heardTranscript: az.DisplayText || '',
                  overallScore: pa.PronScore ?? pa.AccuracyScore ?? 0,
                  accuracyScore: pa.AccuracyScore,
                  fluencyScore: pa.FluencyScore,
                  completenessScore: pa.CompletenessScore,
                  prosodyScore: pa.ProsodyScore,
                  words: (best.Words || []).map((w) => {
                    const sc = w.PronunciationAssessment?.AccuracyScore ?? 0;
                    const errType = w.PronunciationAssessment?.ErrorType || 'None';
                    const status =
                      errType === 'Omission'
                        ? 'missing'
                        : errType === 'Insertion'
                          ? 'extra'
                          : sc >= 80
                            ? 'good'
                            : sc >= 60
                              ? 'practice'
                              : 'fix';
                    return {
                      word: w.Word || '',
                      status,
                      score: sc,
                      tipVi:
                        status === 'good'
                          ? ''
                          : status === 'missing'
                            ? 'Bỏ sót từ này khi đọc.'
                            : status === 'extra'
                              ? 'Đọc thừa từ này.'
                              : 'Cần luyện phát âm rõ nguyên âm/phụ âm và âm cuối.',
                    };
                  }),
                  strengthsVi: ['Đã hoàn tất đánh giá phát âm chuyên sâu từ bản ghi âm.'],
                  improvementsVi: ['Luyện đọc chậm lại các từ có mức "Cần sửa" hoặc "Cần luyện thêm".'],
                  summaryVi: 'Đánh giá phát âm hoàn tất qua dịch vụ chuyên sâu.',
                },
              });
              return;
            }
          }
        } catch {
          // Fall through cleanly to Gemini multimodal assessment
        }
      }

      // Default Tier 3: Free-tier Gemini Multimodal Audio Pronunciation Assessment
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          ok: false,
          unavailable: true,
          error: 'Dịch vụ đánh giá phát âm AI trực tuyến hiện chưa sẵn sàng.',
        });
        return;
      }

      const audioPart = {
        inlineData: {
          mimeType: mimeType && mimeType.startsWith('audio/') ? mimeType : 'audio/webm',
          data: audioBase64,
        },
      };

      const prompt = `Bạn là giám khảo và chuyên gia ngữ âm Tiếng Anh THPT Việt Nam (giọng chuẩn mục tiêu: ${safeAccent === 'en-GB' ? 'Anh-Anh (UK)' : 'Anh-Mỹ (US)'}).
Hãy NGHE KỸ đoạn âm thanh đính kèm của học sinh và đánh giá TRUNG THỰC khả năng phát âm so với nội dung mẫu sau:
- Chế độ luyện: ${mode || 'sentence'}
- Nội dung mẫu (Target text): "${cleanTarget}"
${ipa ? `- Phiên âm IPA tham khảo: ${ipa}` : ''}
- Thời lượng bản ghi: ${Number(durationSec || 0).toFixed(1)} giây

NGUYÊN TẮC BẮT BUỘC:
1. Chỉ chấm điểm dựa trên những gì THỰC SỰ NGHE ĐƯỢC trong tệp âm thanh. Nếu âm thanh không có tiếng nói rõ ràng hoặc nói nội dung hoàn toàn khác, chấm điểm thấp trung thực và giải thích rõ.
2. Ghi lại chính xác những gì bạn nghe được vào heardTranscript.
3. Đánh giá thang 0–100 cho: overallScore, accuracyScore (độ chính xác âm/âm cuối), fluencyScore (độ trôi chảy), completenessScore (độ đầy đủ so với văn bản mẫu), prosodyScore (trọng âm & ngữ điệu).
4. Với từng từ trong targetText (và từ thừa nếu có), trả status: "good" (>=80), "practice" (60–79), "fix" (<60), "missing" (bỏ sót), hoặc "extra" (đọc thừa). Với các từ chưa tốt, chỉ rõ lỗi âm vị (ví dụ: thiếu âm cuối /s/, /t/, /d/, /ed/, sai trọng âm, nhầm /θ/–/s/...) trong phonemeIssue và hướng dẫn cách đặt môi/lưỡi ngắn gọn bằng tiếng Việt trong tipVi.
5. Trả lời 100% bằng tiếng Việt rõ ràng, thân thiện, mang tính sư phạm cho strengthsVi, improvementsVi và summaryVi.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {parts: [audioPart, {text: prompt}]},
        config: {
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['heardTranscript', 'overallScore', 'accuracyScore', 'completenessScore', 'words', 'summaryVi'],
            properties: {
              heardTranscript: {type: Type.STRING},
              overallScore: {type: Type.NUMBER},
              accuracyScore: {type: Type.NUMBER},
              fluencyScore: {type: Type.NUMBER},
              completenessScore: {type: Type.NUMBER},
              prosodyScore: {type: Type.NUMBER},
              words: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: {type: Type.STRING},
                    status: {type: Type.STRING},
                    score: {type: Type.NUMBER},
                    phonemeIssue: {type: Type.STRING},
                    tipVi: {type: Type.STRING},
                  },
                },
              },
              strengthsVi: {type: Type.ARRAY, items: {type: Type.STRING}},
              improvementsVi: {type: Type.ARRAY, items: {type: Type.STRING}},
              summaryVi: {type: Type.STRING},
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ok: true, provider: 'gemini', data: parsed});
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ok: false, error: info.message});
    }
  });

  // ============================================================================
  // English Smart Remote: Real-time Presentation Control (WebSocket + SSE + REST)
  // ============================================================================
  interface RemoteRoomState {
    sessionCode: string;
    teacherId: string;
    lessonId?: string;
    lessonTitle: string;
    slideIndex: number;
    totalSlides: number;
    showAnswers: boolean;
    showExplanations: boolean;
    timerRunning: boolean;
    timerSec: number;
    zoom: number;
    frozen: boolean;
    studentImageUrl: string | null;
    annotations: Array<{
      id: string;
      tool: string;
      color: string;
      width: number;
      points: Array<{x: number; y: number}>;
    }>;
    lastCommand?: {id: string; type: string; value?: number; ts: number};
    updatedAtMs: number;
  }

  const remoteRooms = new Map<string, RemoteRoomState>();
  const remoteWsClients = new Map<string, Set<WebSocket>>();
  const remoteSseClients = new Map<string, Set<express.Response>>();

  const pruneOldRooms = () => {
    const cutoff = Date.now() - 6 * 60 * 60 * 1000;
    for (const [code, room] of remoteRooms.entries()) {
      if (room.updatedAtMs < cutoff) {
        remoteRooms.delete(code);
        remoteWsClients.delete(code);
        remoteSseClients.delete(code);
      }
    }
  };

  const broadcastRemoteRoom = (code: string, state: RemoteRoomState) => {
    const serialized = JSON.stringify({type: 'state', state});
    const wsSet = remoteWsClients.get(code);
    if (wsSet) {
      for (const client of wsSet) {
        if (client.readyState === 1) {
          client.send(serialized);
        }
      }
    }
    const sseSet = remoteSseClients.get(code);
    if (sseSet) {
      for (const resStream of sseSet) {
        resStream.write(`data: ${serialized}\n\n`);
      }
    }
  };

  app.post('/api/remote/sessions', (req, res) => {
    pruneOldRooms();
    const body = req.body as Partial<RemoteRoomState>;
    const code = String(body.sessionCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    if (code.length < 4) {
      res.status(400).json({ok: false, error: 'Mã phiên điều khiển không hợp lệ.'});
      return;
    }
    const prev = remoteRooms.get(code);
    const next: RemoteRoomState = {
      sessionCode: code,
      teacherId: String(body.teacherId || prev?.teacherId || 'teacher'),
      lessonId: body.lessonId ?? prev?.lessonId,
      lessonTitle: String(body.lessonTitle || prev?.lessonTitle || 'Bài giảng trình chiếu').slice(0, 200),
      slideIndex: Math.max(0, Number(body.slideIndex ?? prev?.slideIndex ?? 0)),
      totalSlides: Math.max(1, Number(body.totalSlides ?? prev?.totalSlides ?? 1)),
      showAnswers: Boolean(body.showAnswers ?? prev?.showAnswers ?? false),
      showExplanations: Boolean(body.showExplanations ?? prev?.showExplanations ?? false),
      timerRunning: Boolean(body.timerRunning ?? prev?.timerRunning ?? false),
      timerSec: Math.max(0, Number(body.timerSec ?? prev?.timerSec ?? 180)),
      zoom: Math.min(2.5, Math.max(0.75, Number(body.zoom ?? prev?.zoom ?? 1))),
      frozen: Boolean(body.frozen ?? prev?.frozen ?? false),
      studentImageUrl:
        body.studentImageUrl !== undefined ? body.studentImageUrl : (prev?.studentImageUrl ?? null),
      annotations: Array.isArray(body.annotations) ? body.annotations : (prev?.annotations ?? []),
      lastCommand: body.lastCommand ?? prev?.lastCommand,
      updatedAtMs: Date.now(),
    };
    remoteRooms.set(code, next);
    broadcastRemoteRoom(code, next);
    res.json({ok: true, state: next});
  });

  app.get('/api/remote/sessions/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    const room = remoteRooms.get(code);
    if (!room) {
      res.status(404).json({ok: false, error: 'Không tìm thấy phiên trình chiếu hoặc phiên đã kết thúc.'});
      return;
    }
    res.json({ok: true, state: room});
  });

  app.post('/api/remote/sessions/:code/command', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    const room = remoteRooms.get(code);
    if (!room) {
      res.status(404).json({ok: false, error: 'Phiên trình chiếu không còn hoạt động.'});
      return;
    }
    const body = req.body as {
      type?: string;
      value?: number;
      studentImageUrl?: string | null;
      stroke?: RemoteRoomState['annotations'][number];
    };
    const now = Date.now();
    const cmdId = `cmd_${now}_${Math.random().toString(36).slice(2, 6)}`;

    switch (body.type) {
      case 'next':
        room.slideIndex = Math.min(room.totalSlides - 1, room.slideIndex + 1);
        break;
      case 'prev':
        room.slideIndex = Math.max(0, room.slideIndex - 1);
        break;
      case 'goto':
        if (typeof body.value === 'number') {
          room.slideIndex = Math.max(0, Math.min(room.totalSlides - 1, Math.round(body.value)));
        }
        break;
      case 'toggle_answers':
        room.showAnswers = !room.showAnswers;
        break;
      case 'toggle_explanations':
        room.showExplanations = !room.showExplanations;
        break;
      case 'timer_toggle':
        room.timerRunning = !room.timerRunning;
        break;
      case 'timer_reset':
        room.timerRunning = false;
        room.timerSec = typeof body.value === 'number' ? Math.max(10, Math.round(body.value)) : 180;
        break;
      case 'zoom':
        if (typeof body.value === 'number') {
          room.zoom = Math.min(2.5, Math.max(0.75, Number(body.value.toFixed(2))));
        }
        break;
      case 'freeze_toggle':
        room.frozen = !room.frozen;
        break;
      case 'student_image':
        if (typeof body.studentImageUrl === 'string' && body.studentImageUrl.length <= 10 * 1024 * 1024) {
          room.studentImageUrl = body.studentImageUrl;
          room.annotations = [];
          room.frozen = false;
        }
        break;
      case 'add_stroke':
        if (body.stroke && Array.isArray(body.stroke.points)) {
          room.annotations = [...room.annotations.slice(-80), body.stroke];
        }
        break;
      case 'clear_annotations':
        room.annotations = [];
        break;
      case 'return_lesson':
        room.studentImageUrl = null;
        room.annotations = [];
        room.frozen = false;
        break;
      default:
        break;
    }

    room.lastCommand = {id: cmdId, type: String(body.type || ''), value: body.value, ts: now};
    room.updatedAtMs = now;
    broadcastRemoteRoom(code, room);
    res.json({ok: true, state: room});
  });

  app.get('/api/remote/sessions/:code/events', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    if (!remoteSseClients.has(code)) remoteSseClients.set(code, new Set());
    remoteSseClients.get(code)!.add(res);

    const existing = remoteRooms.get(code);
    if (existing) {
      res.write(`data: ${JSON.stringify({type: 'state', state: existing})}\n\n`);
    }

    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      remoteSseClients.get(code)?.delete(res);
    });
  });

  app.delete('/api/remote/sessions/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    remoteRooms.delete(code);
    res.json({ok: true});
  });

  const httpServer = http.createServer(app);
  const remoteWss = new WebSocketServer({noServer: true});

  remoteWss.on('connection', (ws, req) => {
    const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const code = (parsedUrl.searchParams.get('session') || '').toUpperCase();
    if (!code) {
      ws.close();
      return;
    }
    if (!remoteWsClients.has(code)) remoteWsClients.set(code, new Set());
    remoteWsClients.get(code)!.add(ws);

    const current = remoteRooms.get(code);
    if (current) {
      ws.send(JSON.stringify({type: 'state', state: current}));
    }

    ws.on('close', () => {
      remoteWsClients.get(code)?.delete(ws);
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url && req.url.startsWith('/ws/remote')) {
      remoteWss.handleUpgrade(req, socket, head, (ws) => {
        remoteWss.emit('connection', ws, req);
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`English Lesson Studio server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
