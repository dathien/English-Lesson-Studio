import type {
  BankOption30,
  QuestionBankItemV2,
  QuestionType30Id,
  SmartExplanationData,
} from '../types/education';
import type {CognitiveLevel, EducationLevel, Grade, SkillCategory} from '../types/lesson';
import {getEducationLevelFromGrade} from '../types/lesson';
import {QUESTION_TYPES_30} from './questionTypes30';

const NOW = 1734500000000;
const SAMPLE_SOURCE = 'Học liệu mẫu — cần giáo viên thẩm định';

function opts(arr: Array<[string, string, string?]>): BankOption30[] {
  return arr.map(([label, text, distractorExplanationVi], idx) => ({
    id: `opt-${label.toLowerCase()}-${idx}`,
    label,
    text,
    distractorExplanationVi,
  }));
}

function makeItem(
  typeId: QuestionType30Id,
  idx: number,
  grade: Grade,
  skill: SkillCategory,
  cognitiveLevel: CognitiveLevel,
  promptEn: string,
  correctAnswer: string,
  explanation: SmartExplanationData,
  extra?: Partial<QuestionBankItemV2>,
): QuestionBankItemV2 {
  const level: EducationLevel = getEducationLevelFromGrade(grade);
  const typeMeta = QUESTION_TYPES_30.find((t) => t.id === typeId)!;
  return {
    id: `sample-${typeId}-${idx}`,
    version: 1,
    grade,
    level,
    bookSeries: 'Học liệu mẫu tổng hợp (không gắn SGK chưa xác minh)',
    unitLabel: `Mẫu ${typeMeta.number}.${idx}`,
    skill,
    typeId,
    cognitiveLevel,
    points: typeMeta.defaultPoints,
    promptEn,
    correctAnswer,
    explanation,
    sourceLabel: SAMPLE_SOURCE,
    isSampleTemplate: true,
    status: 'pending_review',
    tags: [typeId, level, 'sample_template'],
    createdAtMs: NOW,
    updatedAtMs: NOW,
    ...extra,
  };
}

export const INITIAL_QUESTION_BANK_30: QuestionBankItemV2[] = [
  // 1. Multiple Choice
  makeItem('multiple_choice', 1, 10, 'grammar', 'recognition', 'She usually ______ to school by bicycle every morning.', 'B', {
    translationVi: 'Cô ấy thường đạp xe đến trường mỗi sáng.',
    grammarStructure: 'Hiện tại đơn (S + V-s/es với chủ ngữ ngôi thứ 3 số ít).',
    whyCorrectVi: 'Trạng từ "usually" diễn tả thói quen; chủ ngữ "She" đi với "goes".',
    reviewFocusVi: 'Thì Hiện tại đơn',
  }, {options: opts([['A', 'go', 'Chưa chia động từ cho ngôi thứ 3 số ít.'], ['B', 'goes'], ['C', 'going', 'Thiếu trợ động từ "is".'], ['D', 'went', 'Quá khứ đơn, không hợp với "every morning".']])}),
  makeItem('multiple_choice', 2, 7, 'vocabulary', 'comprehension', 'We should ______ plastic bottles to protect the environment.', 'A', {
    translationVi: 'Chúng ta nên tái chế chai nhựa để bảo vệ môi trường.',
    keyVocabulary: [{word: 'recycle', ipa: '/ˌriːˈsaɪkl/', meaningVi: 'tái chế'}],
    whyCorrectVi: '"Recycle plastic bottles" là cụm từ tự nhiên đúng ngữ cảnh bảo vệ môi trường.',
  }, {options: opts([['A', 'recycle'], ['B', 'pollute', 'Nghĩa là làm ô nhiễm, trái nghĩa mục tiêu.'], ['C', 'litter', 'Nghĩa là xả rác.'], ['D', 'waste', 'Nghĩa là lãng phí.']])}),
  makeItem('multiple_choice', 3, 12, 'grammar', 'application', 'Had they left earlier, they ______ the last train.', 'C', {
    translationVi: 'Nếu họ rời đi sớm hơn, họ đã không bị lỡ chuyến tàu cuối.',
    grammarStructure: 'Đảo ngữ câu điều kiện loại 3: Had + S + V3/ed, S + would have + V3/ed.',
    whyCorrectVi: 'Mệnh đề điều kiện loại 3 diễn tả giả thiết trái quá khứ.',
  }, {options: opts([['A', 'would not miss', 'Sai dạng câu điều kiện loại 3.'], ['B', 'will not miss', 'Sai thì.'], ['C', 'would not have missed'], ['D', 'had not missed', 'Không dùng quá khứ hoàn thành ở mệnh đề chính.']])}),

  // 2. True / False
  makeItem('true_false', 1, 5, 'reading', 'recognition', 'Read: "Nam goes swimming every Saturday morning." — Statement: Nam swims on Saturdays.', 'A', {
    translationVi: 'Nam đi bơi mỗi sáng thứ Bảy. — Nhận định: Nam bơi vào thứ Bảy.',
    whyCorrectVi: 'Thông tin trùng khớp hoàn toàn với câu gốc.',
    evidenceQuote: 'Nam goes swimming every Saturday morning.',
  }, {options: opts([['A', 'True'], ['B', 'False', 'Sai vì câu gốc khẳng định mỗi sáng thứ Bảy.']])}),
  makeItem('true_false', 2, 8, 'reading', 'comprehension', 'Read: "The library closes at 5 p.m. on weekdays and 3 p.m. on Saturdays." — Statement: The library is open until 5 p.m. on Saturdays.', 'B', {
    translationVi: 'Thư viện đóng cửa lúc 5 giờ chiều ngày thường và 3 giờ chiều thứ Bảy.',
    whyCorrectVi: 'Thứ Bảy thư viện đóng lúc 3 p.m., không phải 5 p.m.',
    evidenceQuote: '3 p.m. on Saturdays',
  }, {options: opts([['A', 'True', 'Không đúng với thông tin ngày thứ Bảy.'], ['B', 'False']])}),
  makeItem('true_false', 3, 11, 'reading', 'comprehension', 'Read: "Solar power is a renewable energy source that does not produce carbon emissions during operation." — Statement: Solar panels generate no carbon emissions when operating.', 'A', {
    translationVi: 'Năng lượng mặt trời là nguồn tái tạo không tạo khí thải carbon khi vận hành.',
    whyCorrectVi: '"does not produce carbon emissions during operation" tương đương "generate no carbon emissions when operating".',
    evidenceQuote: 'does not produce carbon emissions during operation',
  }, {options: opts([['A', 'True'], ['B', 'False']])}),

  // 3. Listen and Number
  makeItem('listen_and_number', 1, 3, 'listening', 'recognition', 'Listen and number the activities in order (enter numbers separated by commas, e.g., 2,1,3,4): (1) read a book, (2) ride a bike, (3) play chess, (4) draw a picture.', '2,1,4,3', {
    translationVi: 'Nghe và đánh số thứ tự hoạt động: đạp xe → đọc sách → vẽ tranh → chơi cờ.',
    whyCorrectVi: 'Theo kịch bản nghe: First ride a bike (2), then read a book (1), next draw a picture (4), finally play chess (3).',
    evidenceQuote: 'First, I ride a bike. Then I read a book. After that, I draw a picture. Finally, I play chess.',
  }, {audioScript: 'First, I ride a bike. Then I read a book. After that, I draw a picture. Finally, I play chess.'}),
  makeItem('listen_and_number', 2, 4, 'listening', 'recognition', 'Listen and number the weather reports (e.g., 3,1,2): (1) rainy, (2) windy, (3) sunny.', '3,1,2', {
    translationVi: 'Thứ tự thời tiết: nắng (3) → mưa (1) → có gió (2).',
    whyCorrectVi: 'Theo thứ tự các câu trong đoạn nghe.',
  }, {audioScript: 'Monday is sunny. Tuesday is rainy. Wednesday is windy.'}),
  makeItem('listen_and_number', 3, 6, 'listening', 'comprehension', 'Listen and number the places visited (e.g., 1,3,2,4): (1) museum, (2) park, (3) market, (4) library.', '1,3,2,4', {
    translationVi: 'Thứ tự địa điểm: bảo tàng → chợ → công viên → thư viện.',
    whyCorrectVi: 'Bám sát từ chỉ thứ tự first, next, then, lastly.',
  }, {audioScript: 'We visited the museum first. Next we walked to the market. Then we relaxed in the park, and lastly we stopped at the library.'}),

  // 4. Listen and Tick
  makeItem('listen_and_tick', 1, 2, 'listening', 'recognition', 'Listen and tick the correct pet mentioned: "I have a small brown dog."', 'B', {
    translationVi: 'Tôi có một chú chó nhỏ màu nâu.',
    whyCorrectVi: 'Từ khóa "brown dog" khớp phương án B.',
  }, {audioScript: 'I have a small brown dog.', options: opts([['A', 'A white cat'], ['B', 'A brown dog'], ['C', 'A green bird']])}),
  makeItem('listen_and_tick', 2, 3, 'listening', 'recognition', 'Listen and tick the time mentioned: "Breakfast is at seven o\'clock."', 'A', {
    translationVi: 'Bữa sáng vào lúc bảy giờ đúng.',
    whyCorrectVi: '"seven o\'clock" tương ứng 7:00.',
  }, {audioScript: "Breakfast is at seven o'clock.", options: opts([['A', '7:00'], ['B', '7:30'], ['C', '8:00']])}),
  makeItem('listen_and_tick', 3, 4, 'listening', 'recognition', 'Listen and tick the subject mentioned: "My favourite subject is Science."', 'C', {
    translationVi: 'Môn học yêu thích của tôi là Khoa học.',
    whyCorrectVi: 'Nhấn mạnh danh từ "Science".',
  }, {audioScript: 'My favourite subject is Science.', options: opts([['A', 'Maths'], ['B', 'Music'], ['C', 'Science']])}),

  // 5. Listen and Match
  makeItem('listen_and_match', 1, 4, 'listening', 'comprehension', 'Listen and match each student with their hobby (format: Lan-Swimming, Minh-Chess):', '{"Lan":"Swimming","Minh":"Chess","Hoa":"Drawing"}', {
    translationVi: 'Nối tên bạn học với sở thích tương ứng.',
    whyCorrectVi: 'Lan thích bơi, Minh thích cờ vua, Hoa thích vẽ.',
  }, {audioScript: 'Lan loves swimming. Minh plays chess every afternoon. Hoa enjoys drawing flowers.', pairs: [{id: 'p1', left: 'Lan', right: 'Swimming'}, {id: 'p2', left: 'Minh', right: 'Chess'}, {id: 'p3', left: 'Hoa', right: 'Drawing'}]}),
  makeItem('listen_and_match', 2, 5, 'listening', 'comprehension', 'Listen and match days with meals:', '{"Monday":"Noodles","Tuesday":"Rice","Friday":"Bread"}', {
    translationVi: 'Thứ Hai: mì, Thứ Ba: cơm, Thứ Sáu: bánh mì.',
    whyCorrectVi: 'Theo thông tin trực tiếp trong đoạn nghe.',
  }, {audioScript: 'On Monday we eat noodles. On Tuesday we have rice. On Friday we prefer bread.', pairs: [{id: 'p1', left: 'Monday', right: 'Noodles'}, {id: 'p2', left: 'Tuesday', right: 'Rice'}, {id: 'p3', left: 'Friday', right: 'Bread'}]}),
  makeItem('listen_and_match', 3, 7, 'listening', 'comprehension', 'Listen and match speakers with transport:', '{"Tom":"Bus","Anna":"Bike","Ben":"Train"}', {
    translationVi: 'Tom đi xe buýt, Anna đi xe đạp, Ben đi tàu hỏa.',
    whyCorrectVi: 'Dựa vào phương tiện đi kèm từng tên người.',
  }, {audioScript: 'Tom goes by bus. Anna rides her bike. Ben takes the train.', pairs: [{id: 'p1', left: 'Tom', right: 'Bus'}, {id: 'p2', left: 'Anna', right: 'Bike'}, {id: 'p3', left: 'Ben', right: 'Train'}]}),

  // 6. Listen and Complete
  makeItem('listen_and_complete', 1, 5, 'listening', 'recognition', 'Listen and complete: "The school picnic starts at ______."', 'eight thirty', {
    translationVi: 'Buổi dã ngoại của trường bắt đầu lúc 8 giờ 30.',
    whyCorrectVi: 'Ghi nhận thời gian chính xác trong câu nghe.',
  }, {audioScript: 'The school picnic starts at eight thirty.', acceptedAnswers: ['8:30', '8.30', 'half past eight']}),
  makeItem('listen_and_complete', 2, 8, 'listening', 'comprehension', 'Listen and complete: "Please bring a ______ and a water bottle."', 'notebook', {
    translationVi: 'Vui lòng mang theo một quyển vở và một bình nước.',
    whyCorrectVi: 'Danh từ đứng sau mạo từ "a".',
  }, {audioScript: 'Please bring a notebook and a water bottle.', acceptedAnswers: ['note book']}),
  makeItem('listen_and_complete', 3, 10, 'listening', 'comprehension', 'Listen and complete: "The workshop will be held in Room ______ on Friday."', '204', {
    translationVi: 'Hội thảo sẽ được tổ chức tại Phòng 204 vào thứ Sáu.',
    whyCorrectVi: 'Số phòng nghe rõ là two-zero-four (204).',
  }, {audioScript: 'The workshop will be held in Room 204 on Friday.'}),

  // 7. Listen and Circle
  makeItem('listen_and_circle', 1, 3, 'listening', 'recognition', 'Listen and circle the word you hear: "It is a sunny day."', 'A', {
    translationVi: 'Hôm nay là một ngày nắng đẹp.',
    whyCorrectVi: 'Từ nghe được là "sunny".',
  }, {audioScript: 'It is a sunny day.', options: opts([['A', 'sunny'], ['B', 'rainy'], ['C', 'cloudy']])}),
  makeItem('listen_and_circle', 2, 4, 'listening', 'recognition', 'Listen and circle the number you hear: "There are fourteen chairs."', 'B', {
    translationVi: 'Có mười bốn chiếc ghế.',
    whyCorrectVi: 'Phân biệt âm /tiːn/ trong "fourteen" (14) và /ti/ trong "forty" (40).',
  }, {audioScript: 'There are fourteen chairs.', options: opts([['A', '4'], ['B', '14'], ['C', '40']])}),
  makeItem('listen_and_circle', 3, 6, 'listening', 'recognition', 'Listen and circle the place you hear: "Turn left at the corner."', 'A', {
    translationVi: 'Rẽ trái ở góc đường.',
    whyCorrectVi: 'Hướng dẫn chỉ đường nêu rõ "left".',
  }, {audioScript: 'Turn left at the corner.', options: opts([['A', 'left'], ['B', 'right'], ['C', 'straight']])}),

  // 8. Listen and Write
  makeItem('listen_and_write', 1, 3, 'listening', 'recognition', 'Listen and write the missing word: "My sister is a ______."', 'teacher', {
    translationVi: 'Chị gái tôi là giáo viên.',
    whyCorrectVi: 'Viết đúng chính tả từ "teacher".',
  }, {audioScript: 'My sister is a teacher.'}),
  makeItem('listen_and_write', 2, 5, 'listening', 'comprehension', 'Listen and write the city name: "They flew to ______ last summer."', 'da nang', {
    translationVi: 'Họ đã bay tới Đà Nẵng mùa hè năm ngoái.',
    whyCorrectVi: 'Chấp nhận cả có dấu hoặc không dấu.',
  }, {audioScript: 'They flew to Da Nang last summer.', acceptedAnswers: ['đà nẵng']}),
  makeItem('listen_and_write', 3, 9, 'listening', 'comprehension', 'Listen and write the phone number: "Call me at ______."', '0912345678', {
    translationVi: 'Gọi cho tôi theo số 0912345678.',
    whyCorrectVi: 'Ghi liền chuỗi 10 chữ số nghe được.',
  }, {audioScript: 'Call me at 0912 345 678.', acceptedAnswers: ['0912 345 678', '0912-345-678']}),

  // 9. Listen and Colour
  makeItem('listen_and_colour', 1, 1, 'listening', 'recognition', 'Listen and choose the colour for the school bag: "Colour the school bag blue."', 'blue', {
    translationVi: 'Tô màu xanh dương cho chiếc cặp sách.',
    whyCorrectVi: 'Màu sắc được yêu cầu là "blue".',
  }, {audioScript: 'Colour the school bag blue.', colourTarget: 'school bag', acceptedAnswers: ['xanh dương']}),
  makeItem('listen_and_colour', 2, 2, 'listening', 'recognition', 'Listen and choose the colour for the hat: "Colour the hat yellow."', 'yellow', {
    translationVi: 'Tô màu vàng cho chiếc mũ.',
    whyCorrectVi: 'Màu sắc được yêu cầu là "yellow".',
  }, {audioScript: 'Colour the hat yellow.', colourTarget: 'hat', acceptedAnswers: ['vàng']}),
  makeItem('listen_and_colour', 3, 3, 'listening', 'recognition', 'Listen and choose the colour for the apple: "Colour the apple green."', 'green', {
    translationVi: 'Tô màu xanh lá cho quả táo.',
    whyCorrectVi: 'Màu sắc được yêu cầu là "green".',
  }, {audioScript: 'Colour the apple green.', colourTarget: 'apple', acceptedAnswers: ['xanh lá']}),

  // 10. Picture Selection
  makeItem('picture_selection', 1, 2, 'vocabulary', 'recognition', 'Select the picture label that matches: "a red bicycle".', 'A', {
    translationVi: 'Một chiếc xe đạp màu đỏ.',
    whyCorrectVi: 'Kết hợp đúng màu sắc "red" và danh từ "bicycle".',
  }, {options: opts([['A', '🚲 Red bicycle'], ['B', '🚗 Red car'], ['C', '🚌 Blue bus']])}),
  makeItem('picture_selection', 2, 4, 'vocabulary', 'recognition', 'Select the picture label that matches: "They are watering the flowers."', 'C', {
    translationVi: 'Họ đang tưới hoa.',
    whyCorrectVi: 'Động từ "watering" mô tả hành động tưới cây.',
  }, {options: opts([['A', '📚 Reading books'], ['B', '⚽ Playing football'], ['C', '🌻 Watering flowers']])}),
  makeItem('picture_selection', 3, 6, 'vocabulary', 'comprehension', 'Select the picture label that matches: "a solar panel on a roof".', 'B', {
    translationVi: 'Tấm pin mặt trời trên mái nhà.',
    whyCorrectVi: '"Solar panel" là thiết bị hấp thụ năng lượng mặt trời.',
  }, {options: opts([['A', '🌀 Wind turbine'], ['B', '☀️ Solar panel'], ['C', '💧 Water dam']])}),

  // 11. Picture Matching
  makeItem('picture_matching', 1, 3, 'vocabulary', 'recognition', 'Match each emoji picture with its English word:', '{"🍎":"apple","📖":"book","🚌":"bus"}', {
    translationVi: 'Nối hình minh họa với từ vựng đúng.',
    whyCorrectVi: 'Táo = apple, sách = book, xe buýt = bus.',
  }, {pairs: [{id: 'm1', left: '🍎', right: 'apple'}, {id: 'm2', left: '📖', right: 'book'}, {id: 'm3', left: '🚌', right: 'bus'}]}),
  makeItem('picture_matching', 2, 4, 'vocabulary', 'recognition', 'Match weather symbols with words:', '{"☀️":"sunny","🌧️":"rainy","❄️":"snowy"}', {
    translationVi: 'Nối biểu tượng thời tiết với từ tiếng Anh.',
    whyCorrectVi: 'Mặt trời = sunny, mưa = rainy, tuyết = snowy.',
  }, {pairs: [{id: 'm1', left: '☀️', right: 'sunny'}, {id: 'm2', left: '🌧️', right: 'rainy'}, {id: 'm3', left: '❄️', right: 'snowy'}]}),
  makeItem('picture_matching', 3, 5, 'vocabulary', 'recognition', 'Match transport icons with names:', '{"✈️":"plane","🚢":"ship","🚆":"train"}', {
    translationVi: 'Nối phương tiện với từ đúng.',
    whyCorrectVi: 'Máy bay = plane, tàu thủy = ship, tàu hỏa = train.',
  }, {pairs: [{id: 'm1', left: '✈️', right: 'plane'}, {id: 'm2', left: '🚢', right: 'ship'}, {id: 'm3', left: '🚆', right: 'train'}]}),

  // 12. Look and Write
  makeItem('look_and_write', 1, 2, 'writing', 'recognition', 'Look at the icon (📚) and write the English word (plural):', 'books', {
    translationVi: 'Nhìn hình và viết từ tiếng Anh số nhiều.',
    whyCorrectVi: 'Nhiều quyển sách → "books".',
  }, {acceptedAnswers: ['book']}),
  makeItem('look_and_write', 2, 3, 'writing', 'recognition', 'Look at the clue (🏫 — place where students learn) and write the word:', 'school', {
    translationVi: 'Nơi học sinh học tập → school.',
    whyCorrectVi: 'Từ vựng cơ bản chủ đề trường học.',
  }),
  makeItem('look_and_write', 3, 5, 'writing', 'comprehension', 'Look at the clock cue (06:30) and write the phrase: "half past ______".', 'six', {
    translationVi: '6 giờ 30 phút = half past six.',
    whyCorrectVi: 'Cấu trúc nói giờ hơn: half past + giờ.',
  }, {acceptedAnswers: ['6']}),

  // 13. Look, Read and Answer
  makeItem('look_read_and_answer', 1, 4, 'reading', 'recognition', 'Notice: "Book Fair — Friday, 9:00 a.m. in the School Hall." Question: Where is the Book Fair?', 'in the school hall', {
    translationVi: 'Hội sách diễn ra ở đâu?',
    whyCorrectVi: 'Địa điểm ghi rõ trong thông báo là School Hall.',
    evidenceQuote: 'in the School Hall',
  }, {acceptedAnswers: ['school hall', 'the school hall']}),
  makeItem('look_read_and_answer', 2, 5, 'reading', 'comprehension', 'Note: "Please bring your own bottle. Free water refills available." Question: Is water free?', 'yes, it is', {
    translationVi: 'Nước uống có miễn phí không?',
    whyCorrectVi: 'Cụm "Free water refills" xác nhận miễn phí.',
  }, {acceptedAnswers: ['yes', 'yes it is']}),
  makeItem('look_read_and_answer', 3, 7, 'reading', 'comprehension', 'Sign: "NO PARKING — EMERGENCY EXIT." Question: Can drivers park here?', 'no, they cannot', {
    translationVi: 'Tài xế có được đỗ xe ở đây không?',
    whyCorrectVi: 'Biển báo cấm đỗ xe vì là lối thoát hiểm.',
  }, {acceptedAnswers: ['no', "no, they can't", 'no they cannot']}),

  // 14. Word Matching
  makeItem('word_matching', 1, 5, 'vocabulary', 'recognition', 'Match English words with Vietnamese meanings:', '{"environment":"môi trường","healthy":"khỏe mạnh","volunteer":"tình nguyện viên"}', {
    translationVi: 'Nối từ tiếng Anh với nghĩa tiếng Việt.',
    whyCorrectVi: 'Ba từ vựng thông dụng bậc tiểu học/THCS.',
  }, {pairs: [{id: 'w1', left: 'environment', right: 'môi trường'}, {id: 'w2', left: 'healthy', right: 'khỏe mạnh'}, {id: 'w3', left: 'volunteer', right: 'tình nguyện viên'}]}),
  makeItem('word_matching', 2, 8, 'vocabulary', 'comprehension', 'Match each verb with its natural collocation:', '{"make":"a decision","do":"homework","take":"a photo"}', {
    translationVi: 'Nối động từ với cụm từ cố định.',
    whyCorrectVi: 'make a decision, do homework, take a photo.',
  }, {pairs: [{id: 'w1', left: 'make', right: 'a decision'}, {id: 'w2', left: 'do', right: 'homework'}, {id: 'w3', left: 'take', right: 'a photo'}]}),
  makeItem('word_matching', 3, 11, 'vocabulary', 'comprehension', 'Match adjectives with their synonyms:', '{"crucial":"essential","ancient":"very old","rapid":"quick"}', {
    translationVi: 'Nối tính từ với từ đồng nghĩa.',
    whyCorrectVi: 'Mở rộng vốn từ học thuật THPT.',
  }, {pairs: [{id: 'w1', left: 'crucial', right: 'essential'}, {id: 'w2', left: 'ancient', right: 'very old'}, {id: 'w3', left: 'rapid', right: 'quick'}]}),

  // 15. Odd One Out
  makeItem('odd_one_out', 1, 3, 'vocabulary', 'recognition', 'Choose the odd one out:', 'D', {
    translationVi: 'Tìm từ khác loại.',
    whyCorrectVi: 'apple, banana, orange là trái cây; table là đồ vật.',
  }, {options: opts([['A', 'apple'], ['B', 'banana'], ['C', 'orange'], ['D', 'table']])}),
  makeItem('odd_one_out', 2, 6, 'vocabulary', 'recognition', 'Choose the odd one out:', 'C', {
    translationVi: 'Tìm từ khác loại.',
    whyCorrectVi: 'bus, train, plane là phương tiện; library là địa điểm.',
  }, {options: opts([['A', 'bus'], ['B', 'train'], ['C', 'library'], ['D', 'plane']])}),
  makeItem('odd_one_out', 3, 10, 'vocabulary', 'comprehension', 'Choose the odd one out (part of speech):', 'B', {
    translationVi: 'Chọn từ khác từ loại.',
    whyCorrectVi: 'beauty là danh từ; beautiful, careful, useful đều là tính từ.',
  }, {options: opts([['A', 'beautiful'], ['B', 'beauty'], ['C', 'careful'], ['D', 'useful']])}),

  // 16. Word Formation
  makeItem('word_formation', 1, 8, 'vocabulary', 'application', 'Give the correct form of the word: "Air ______ is a serious problem in big cities." (POLLUTE)', 'pollution', {
    translationVi: 'Ô nhiễm không khí là vấn đề nghiêm trọng ở các thành phố lớn.',
    grammarStructure: 'Danh từ làm chủ ngữ sau tính từ/danh từ bổ nghĩa "Air".',
    whyCorrectVi: 'POLLUTE (v) → pollution (n).',
  }),
  makeItem('word_formation', 2, 10, 'vocabulary', 'application', 'Give the correct form of the word: "She spoke ______ so everyone could understand." (CLEAR)', 'clearly', {
    translationVi: 'Cô ấy nói rõ ràng để mọi người đều hiểu.',
    grammarStructure: 'Trạng từ bổ nghĩa cho động từ thường "spoke".',
    whyCorrectVi: 'CLEAR (adj) → clearly (adv).',
  }),
  makeItem('word_formation', 3, 12, 'vocabulary', 'application', 'Give the correct form of the word: "The team made an ______ recovery in the final match." (IMPRESS)', 'impressive', {
    translationVi: 'Đội bóng đã có màn lội ngược dòng ấn tượng trong trận chung kết.',
    grammarStructure: 'Tính từ đứng trước danh từ "recovery".',
    whyCorrectVi: 'IMPRESS (v) → impressive (adj).',
  }),

  // 17. Gap Filling
  makeItem('gap_filling', 1, 5, 'grammar', 'recognition', 'Fill in one word: "I am interested ______ learning English."', 'in', {
    translationVi: 'Tôi hứng thú với việc học tiếng Anh.',
    grammarStructure: 'be interested in + V-ing / N.',
    whyCorrectVi: 'Giới từ cố định đi với "interested" là "in".',
  }),
  makeItem('gap_filling', 2, 9, 'grammar', 'comprehension', 'Fill in one word: "Despite ______ tired, he finished his project on time."', 'being', {
    translationVi: 'Mặc dù mệt, anh ấy vẫn hoàn thành dự án đúng hạn.',
    grammarStructure: 'Despite + V-ing / Noun phrase.',
    whyCorrectVi: 'Sau giới từ "Despite" cần danh động từ "being".',
  }),
  makeItem('gap_filling', 3, 11, 'grammar', 'application', 'Fill in one word: "Neither Lan ______ Minh attended the meeting yesterday."', 'nor', {
    translationVi: 'Cả Lan lẫn Minh đều không tham dự cuộc họp hôm qua.',
    grammarStructure: 'Cặp liên từ tương quan: neither ... nor ...',
    whyCorrectVi: '"Neither" luôn đi với "nor".',
  }),

  // 18. Reading Cloze
  makeItem('reading_cloze', 1, 8, 'reading', 'comprehension', 'Choose the word for blank (1): "Trees help (1) ______ the air by absorbing carbon dioxide."', 'A', {
    translationVi: 'Cây xanh giúp làm sạch không khí bằng cách hấp thụ khí CO2.',
    whyCorrectVi: '"help (to) clean the air" phù hợp ngữ nghĩa và cấu trúc.',
  }, {options: opts([['A', 'clean'], ['B', 'dirty'], ['C', 'break'], ['D', 'noise']])}),
  makeItem('reading_cloze', 2, 10, 'reading', 'comprehension', 'Choose the linker for blank (2): "Online learning is flexible; (2) ______, students need strong self-discipline."', 'B', {
    translationVi: 'Học trực tuyến linh hoạt; tuy nhiên, học sinh cần tính tự giác cao.',
    whyCorrectVi: 'Hai vế đối lập ý nghĩa → dùng "however".',
  }, {options: opts([['A', 'therefore', 'Chỉ kết quả, không đối lập.'], ['B', 'however'], ['C', 'moreover', 'Chỉ bổ sung cùng chiều.'], ['D', 'besides']])}),
  makeItem('reading_cloze', 3, 12, 'reading', 'application', 'Choose the relative pronoun: "The scientist ______ discovery saved millions won the prize."', 'C', {
    translationVi: 'Nhà khoa học có phát minh cứu sống hàng triệu người đã đoạt giải.',
    whyCorrectVi: 'Cần đại từ quan hệ sở hữu đứng trước danh từ "discovery" → "whose".',
  }, {options: opts([['A', 'who'], ['B', 'which'], ['C', 'whose'], ['D', 'whom']])}),

  // 19. Reading Comprehension
  makeItem('reading_comprehension', 1, 7, 'reading', 'comprehension', 'Passage: "Minh walks 15 minutes to school every day because it keeps him active and saves fuel." Question: Why does Minh walk to school?', 'B', {
    translationVi: 'Minh đi bộ đến trường để năng động hơn và tiết kiệm nhiên liệu.',
    whyCorrectVi: 'Thông tin nêu trực tiếp sau liên từ "because".',
    evidenceQuote: 'keeps him active and saves fuel',
  }, {options: opts([['A', 'He has no shoes.'], ['B', 'It keeps him active and saves fuel.'], ['C', 'His school is 15 km away.'], ['D', 'He dislikes walking.']])}),
  makeItem('reading_comprehension', 2, 10, 'reading', 'comprehension', 'Passage: "Community gardens provide fresh vegetables and bring neighbours together." Question: What is the main idea?', 'A', {
    translationVi: 'Vườn cộng đồng cung cấp rau sạch và gắn kết hàng xóm.',
    whyCorrectVi: 'Đoạn nêu hai lợi ích chính của vườn cộng đồng.',
  }, {options: opts([['A', 'Benefits of community gardens'], ['B', 'How to buy farmland'], ['C', 'History of supermarkets'], ['D', 'Winter farming tools']])}),
  makeItem('reading_comprehension', 3, 12, 'reading', 'high_application', 'Passage: "While automation removes repetitive tasks, workers with creativity and empathy remain indispensable." Question: What can be inferred?', 'C', {
    translationVi: 'Dù tự động hóa thay thế việc lặp lại, người lao động sáng tạo và đồng cảm vẫn không thể thiếu.',
    whyCorrectVi: 'Suy luận hợp lý là kỹ năng con người ngày càng giá trị.',
  }, {options: opts([['A', 'All jobs will disappear.'], ['B', 'Creativity is unimportant.'], ['C', 'Human soft skills stay valuable.'], ['D', 'Machines feel empathy.']])}),

  // 20. Sentence Completion
  makeItem('sentence_completion', 1, 6, 'writing', 'comprehension', 'Complete the sentence using cues: "She / enjoy / read / science books."', 'She enjoys reading science books.', {
    translationVi: 'Cô ấy thích đọc sách khoa học.',
    grammarStructure: 'enjoy + V-ing.',
    whyCorrectVi: 'Chia động từ "enjoys" và đổi "read" → "reading".',
  }, {acceptedAnswers: ['she enjoys reading science books']}),
  makeItem('sentence_completion', 2, 9, 'writing', 'application', 'Complete the sentence: "If it rains tomorrow, we ______." (stay home)', 'If it rains tomorrow, we will stay home.', {
    translationVi: 'Nếu ngày mai trời mưa, chúng tôi sẽ ở nhà.',
    grammarStructure: 'Câu điều kiện loại 1: If + S + V(s/es), S + will + V.',
    whyCorrectVi: 'Dùng "will stay home" ở mệnh đề chính.',
  }, {acceptedAnswers: ['will stay home', 'we will stay home', 'will stay at home']}),
  makeItem('sentence_completion', 3, 11, 'writing', 'application', 'Complete the sentence: "I wish I ______ speak Japanese fluently."', 'could', {
    translationVi: 'Tôi ước mình có thể nói tiếng Nhật trôi chảy.',
    grammarStructure: 'Wish ở hiện tại: S + wish + S + V2/ed / could + V.',
    whyCorrectVi: 'Lùi thì "can" thành "could".',
  }, {acceptedAnswers: ['i wish i could speak japanese fluently']}),

  // 21. Sentence Transformation
  makeItem('sentence_transformation', 1, 9, 'writing', 'application', 'Rewrite without changing meaning: "They built this bridge in 2010." → "This bridge ______"', 'This bridge was built in 2010.', {
    translationVi: 'Cây cầu này được xây dựng vào năm 2010.',
    grammarStructure: 'Câu bị động quá khứ đơn: S + was/were + V3/ed.',
    whyCorrectVi: 'Đưa tân ngữ "this bridge" lên làm chủ ngữ bị động.',
  }, {acceptedAnswers: ['was built in 2010', 'this bridge was built in 2010']}),
  makeItem('sentence_transformation', 2, 10, 'writing', 'application', 'Rewrite: "It took her two hours to finish the essay." → "She spent ______"', 'She spent two hours finishing the essay.', {
    translationVi: 'Cô ấy dành hai giờ để hoàn thành bài luận.',
    grammarStructure: 'It takes/took + O + time + to V = S + spend/spent + time + V-ing.',
    whyCorrectVi: 'Sau "spend + time" dùng V-ing.',
  }, {acceptedAnswers: ['two hours finishing the essay', 'she spent two hours finishing the essay']}),
  makeItem('sentence_transformation', 3, 12, 'writing', 'high_application', 'Rewrite using "Although": "In spite of the heavy rain, they played the match."', 'Although it rained heavily, they played the match.', {
    translationVi: 'Mặc dù trời mưa to, họ vẫn thi đấu.',
    grammarStructure: 'In spite of + Noun phrase = Although + Clause.',
    whyCorrectVi: 'Chuyển cụm danh từ thành mệnh đề hoàn chỉnh.',
  }, {acceptedAnswers: ['although the rain was heavy, they played the match']}),

  // 22. Sentence Reordering
  makeItem('sentence_reordering', 1, 4, 'writing', 'recognition', 'Reorder the words: "always / up / early / I / get / ."', 'I always get up early.', {
    translationVi: 'Tôi luôn thức dậy sớm.',
    grammarStructure: 'Trạng từ tần suất đứng trước động từ thường.',
    whyCorrectVi: 'S + always + V + adv.',
  }, {acceptedAnswers: ['i always get up early']}),
  makeItem('sentence_reordering', 2, 7, 'writing', 'comprehension', 'Reorder the words: "should / water / we / save / clean / ."', 'We should save clean water.', {
    translationVi: 'Chúng ta nên tiết kiệm nước sạch.',
    whyCorrectVi: 'Cụm danh từ "clean water" làm tân ngữ sau "save".',
  }, {acceptedAnswers: ['we should save clean water']}),
  makeItem('sentence_reordering', 3, 10, 'writing', 'application', 'Reorder the sentences into a logical paragraph (e.g., B-A-C): (A) Next, separate plastic from paper. (B) First, keep two bins at home. (C) Finally, drop them at a recycling point.', 'B-A-C', {
    translationVi: 'Sắp xếp thứ tự câu: First (B) → Next (A) → Finally (C).',
    whyCorrectVi: 'Dựa vào các từ nối trình tự thời gian.',
  }, {acceptedAnswers: ['b,a,c', 'b a c', 'BAC']}),

  // 23. Error Identification
  makeItem('error_identification', 1, 7, 'grammar', 'comprehension', 'Find the underlined part that needs correction: "He (A) go to (B) the library (C) every (D) afternoon."', 'A', {
    translationVi: 'Anh ấy đến thư viện mỗi buổi chiều.',
    whyCorrectVi: 'Chủ ngữ "He" cần động từ chia ngôi thứ 3 số ít: "go" → "goes".',
  }, {options: opts([['A', 'go'], ['B', 'the library'], ['C', 'every'], ['D', 'afternoon']])}),
  makeItem('error_identification', 2, 9, 'grammar', 'comprehension', 'Find the error: "She (A) suggested (B) to visit (C) the museum (D) tomorrow."', 'B', {
    translationVi: 'Cô ấy đề xuất đi thăm bảo tàng vào ngày mai.',
    whyCorrectVi: 'Cấu trúc "suggest + V-ing" → sửa "to visit" thành "visiting".',
  }, {options: opts([['A', 'suggested'], ['B', 'to visit'], ['C', 'the museum'], ['D', 'tomorrow']])}),
  makeItem('error_identification', 3, 12, 'grammar', 'application', 'Find the error: "Each of (A) the students (B) have submitted (C) the report (D) on time."', 'B', {
    translationVi: 'Mỗi học sinh đều đã nộp báo cáo đúng hạn.',
    whyCorrectVi: '"Each of + N số nhiều" đi với động từ số ít → "have" thành "has".',
  }, {options: opts([['A', 'the students'], ['B', 'have submitted'], ['C', 'the report'], ['D', 'on time']])}),

  // 24. Short Answer
  makeItem('short_answer', 1, 5, 'reading', 'recognition', 'What is the opposite of "expensive"? (Write one word)', 'cheap', {
    translationVi: 'Từ trái nghĩa với "expensive" (đắt) là "cheap" (rẻ).',
    whyCorrectVi: 'Cặp tính từ trái nghĩa cơ bản.',
  }, {acceptedAnswers: ['inexpensive']}),
  makeItem('short_answer', 2, 8, 'reading', 'comprehension', 'How many days are there in a leap year?', '366', {
    translationVi: 'Một năm nhuận có bao nhiêu ngày?',
    whyCorrectVi: 'Tháng 2 có 29 ngày nên tổng là 366 ngày.',
  }, {acceptedAnswers: ['366 days', 'three hundred and sixty-six']}),
  makeItem('short_answer', 3, 10, 'reading', 'comprehension', 'Which tense is used in "She has lived here since 2020"?', 'present perfect', {
    translationVi: 'Câu dùng thì Hiện tại hoàn thành (Present Perfect).',
    whyCorrectVi: 'Dấu hiệu: "has lived" + "since 2020".',
  }, {acceptedAnswers: ['present perfect tense', 'hiện tại hoàn thành']}),

  // 25. Dialogue Completion
  makeItem('dialogue_completion', 1, 4, 'speaking', 'recognition', 'A: "Thank you for helping me!" — B: "______"', 'B', {
    translationVi: 'Cảm ơn đã giúp tôi! — Không có gì đâu!',
    whyCorrectVi: 'Cách đáp lại lời cảm ơn tự nhiên là "You\'re welcome!"',
  }, {options: opts([['A', 'I am sorry.'], ['B', "You're welcome!"], ['C', 'Goodbye!'], ['D', 'See you yesterday.']])}),
  makeItem('dialogue_completion', 2, 8, 'speaking', 'comprehension', 'A: "Would you like to join our English club?" — B: "______"', 'A', {
    translationVi: 'Bạn có muốn tham gia câu lạc bộ tiếng Anh không? — Mình rất thích!',
    whyCorrectVi: 'Lời mời "Would you like..." đáp lại bằng "I\'d love to!"',
  }, {options: opts([['A', "I'd love to!"], ['B', "Yes, I don't."], ['C', 'Not at all.'], ['D', 'No, thank you for asking me to stand.']])}),
  makeItem('dialogue_completion', 3, 11, 'speaking', 'application', 'A: "Do you mind if I open the window?" — B: "______"', 'C', {
    translationVi: 'Bạn có phiền nếu tôi mở cửa sổ không? — Không đâu, cứ tự nhiên!',
    whyCorrectVi: 'Câu hỏi "Do you mind...?" trả lời phủ định "Not at all" để đồng ý.',
  }, {options: opts([['A', 'Yes, go ahead.'], ['B', 'Never mind.'], ['C', 'Not at all, please do.'], ['D', 'I opened it.']])}),

  // 26. Table / Form Completion
  makeItem('table_form_completion', 1, 6, 'listening', 'comprehension', 'Club Form — Club Name: Green Earth | Meeting Day: ______ (from note: "We meet every Wednesday after school.")', 'wednesday', {
    translationVi: 'Ngày họp câu lạc bộ: Thứ Tư.',
    whyCorrectVi: 'Trích xuất đúng danh từ thứ trong tuần từ ghi chú.',
  }, {acceptedAnswers: ['every wednesday']}),
  makeItem('table_form_completion', 2, 9, 'reading', 'comprehension', 'Event Table — Workshop Fee: ______ (from text: "Admission costs 50,000 VND per student.")', '50,000 vnd', {
    translationVi: 'Lệ phí hội thảo: 50.000 VNĐ/học sinh.',
    whyCorrectVi: 'Ghi rõ số tiền và đơn vị.',
  }, {acceptedAnswers: ['50000 vnd', '50,000', '50000']}),
  makeItem('table_form_completion', 3, 11, 'listening', 'comprehension', 'Booking Form — Check-in Date: ______ (from audio: "I will arrive on October 12th.")', 'october 12th', {
    translationVi: 'Ngày nhận phòng: 12 tháng 10.',
    whyCorrectVi: 'Ghi nhận đúng ngày tháng.',
  }, {audioScript: 'I will arrive on October 12th.', acceptedAnswers: ['12 october', 'oct 12', 'october 12']}),

  // 27. Mind Map Completion
  makeItem('mind_map_completion', 1, 5, 'vocabulary', 'recognition', 'Mind Map "Healthy Habits": [Drink water] — [Exercise] — [Sleep ______ hours].', '8', {
    translationVi: 'Thói quen lành mạnh: Uống nước — Tập thể dục — Ngủ 8 tiếng.',
    whyCorrectVi: 'Khuyến nghị thời lượng ngủ chuẩn cho học sinh khoảng 8 giờ.',
  }, {acceptedAnswers: ['eight', '7-8', '8-9']}),
  makeItem('mind_map_completion', 2, 8, 'vocabulary', 'comprehension', 'Mind Map "3Rs for Environment": [Reduce] — [Reuse] — [______].', 'recycle', {
    translationVi: 'Ba nguyên tắc bảo vệ môi trường: Giảm thiểu — Tái sử dụng — Tái chế.',
    whyCorrectVi: '3Rs = Reduce, Reuse, Recycle.',
  }),
  makeItem('mind_map_completion', 3, 10, 'vocabulary', 'comprehension', 'Mind Map "Renewable Energy": [Solar] — [Wind] — [______].', 'hydro', {
    translationVi: 'Năng lượng tái tạo: Mặt trời — Gió — Thủy điện.',
    whyCorrectVi: 'Chấp nhận các nguồn tái tạo chính khác.',
  }, {acceptedAnswers: ['hydropower', 'water', 'geothermal', 'biomass']}),

  // 28. Pronunciation and Stress
  makeItem('pronunciation_and_stress', 1, 6, 'pronunciation', 'recognition', 'Choose the word whose underlined "-ed" part is pronounced differently: work(ed), watch(ed), stopp(ed), play(ed).', 'D', {
    translationVi: 'Chọn từ có đuôi -ed phát âm khác.',
    whyCorrectVi: 'worked, watched, stopped phát âm /t/; played phát âm /d/.',
  }, {options: opts([['A', 'work<u>ed</u>'], ['B', 'watch<u>ed</u>'], ['C', 'stopp<u>ed</u>'], ['D', 'play<u>ed</u>']])}),
  makeItem('pronunciation_and_stress', 2, 9, 'pronunciation', 'comprehension', 'Choose the word that differs in primary stress: teacher, student, doctor, hotel.', 'D', {
    translationVi: 'Chọn từ có trọng âm chính khác vị trí.',
    whyCorrectVi: 'teacher, student, doctor nhấn âm 1; hotel nhấn âm 2.',
  }, {options: opts([['A', 'teacher'], ['B', 'student'], ['C', 'doctor'], ['D', 'hotel']])}),
  makeItem('pronunciation_and_stress', 3, 12, 'pronunciation', 'application', 'Choose the word that differs in primary stress: decision, advantage, history, pollution.', 'C', {
    translationVi: 'Chọn từ có trọng âm chính khác.',
    whyCorrectVi: 'history nhấn âm 1; decision, advantage, pollution nhấn âm 2.',
  }, {options: opts([['A', 'decision'], ['B', 'advantage'], ['C', 'history'], ['D', 'pollution']])}),

  // 29. Speaking Task
  makeItem('speaking_task', 1, 4, 'speaking', 'application', 'Talk for 45 seconds about your favourite hobby: what it is, when you do it, and why you like it.', 'Chấm theo rubric (không chấm tự động)', {
    translationVi: 'Nói khoảng 45 giây về sở thích yêu thích của em.',
    whyCorrectVi: 'Đánh giá dựa trên độ lưu loát, từ vựng, ngữ pháp và phát âm bởi giáo viên.',
    reviewFocusVi: 'Luyện cấu trúc: My favourite hobby is... because...',
  }, {rubric: [{id: 'r1', label: 'Nội dung & Hoàn thành nhiệm vụ', maxPoints: 0.75, descriptor: 'Trả lời đủ 3 ý gợi ý'}, {id: 'r2', label: 'Từ vựng & Ngữ pháp', maxPoints: 0.75, descriptor: 'Dùng đúng từ về sở thích và thì hiện tại đơn'}, {id: 'r3', label: 'Phát âm & Lưu loát', maxPoints: 0.5, descriptor: 'Rõ ràng, dễ nghe'}]}),
  makeItem('speaking_task', 2, 8, 'speaking', 'application', 'Describe a green habit you practice at home or school (1 minute).', 'Chấm theo rubric', {
    translationVi: 'Mô tả một thói quen sống xanh em thực hiện ở nhà hoặc trường.',
    whyCorrectVi: 'Giáo viên nghe bản ghi âm và chấm theo tiêu chí.',
  }, {rubric: [{id: 'r1', label: 'Ý tưởng & Tổ chức', maxPoints: 0.75, descriptor: 'Rõ ràng, mạch lạc'}, {id: 'r2', label: 'Ngôn ngữ', maxPoints: 0.75, descriptor: 'Dùng từ chủ đề môi trường'}, {id: 'r3', label: 'Giao tiếp', maxPoints: 0.5, descriptor: 'Ngữ điệu tự nhiên'}]}),
  makeItem('speaking_task', 3, 11, 'speaking', 'high_application', 'Express your opinion (90 seconds): "Should smartphones be allowed during break time at school?"', 'Chấm theo rubric', {
    translationVi: 'Trình bày quan điểm về việc dùng điện thoại giờ ra chơi.',
    whyCorrectVi: 'Chấm theo lập luận, liên từ, vốn từ học thuật và phát âm.',
  }, {rubric: [{id: 'r1', label: 'Lập luận & Ví dụ', maxPoints: 0.75, descriptor: 'Nêu rõ quan điểm và 2 lý do'}, {id: 'r2', label: 'Từ vựng & Ngữ pháp', maxPoints: 0.75, descriptor: 'Đa dạng cấu trúc'}, {id: 'r3', label: 'Phát âm & Ngữ điệu', maxPoints: 0.5, descriptor: 'Tự tin, đúng trọng âm'}]}),

  // 30. Guided / Free Writing
  makeItem('guided_free_writing', 1, 5, 'writing', 'application', 'Write 4–5 sentences about your family (members, jobs, weekend activity).', 'Chấm theo rubric', {
    translationVi: 'Viết 4–5 câu giới thiệu gia đình em.',
    whyCorrectVi: 'Chấm theo độ chính xác câu, chính tả và đủ ý.',
  }, {rubric: [{id: 'w1', label: 'Nội dung', maxPoints: 0.75, descriptor: 'Đủ ý theo gợi ý'}, {id: 'w2', label: 'Ngữ pháp & Chính tả', maxPoints: 0.75, descriptor: 'Ít lỗi cơ bản'}, {id: 'w3', label: 'Diễn đạt', maxPoints: 0.5, descriptor: 'Câu mạch lạc'}]}),
  makeItem('guided_free_writing', 2, 9, 'writing', 'application', 'Write a short paragraph (80–100 words) giving tips to stay healthy.', 'Chấm theo rubric', {
    translationVi: 'Viết đoạn văn ngắn 80–100 từ chia sẻ mẹo giữ gìn sức khỏe.',
    whyCorrectVi: 'Chấm theo tiêu chí cấu trúc đoạn, từ nối và ngữ pháp.',
  }, {rubric: [{id: 'w1', label: 'Cấu trúc & Ý tưởng', maxPoints: 0.75, descriptor: 'Có câu chủ đề, thân đoạn, kết luận'}, {id: 'w2', label: 'Từ vựng & Liên từ', maxPoints: 0.75, descriptor: 'Dùng từ nối hợp lý'}, {id: 'w3', label: 'Ngữ pháp', maxPoints: 0.5, descriptor: 'Dùng đúng should/must/V-ing'}]}),
  makeItem('guided_free_writing', 3, 12, 'writing', 'high_application', 'Write an opinion paragraph (120–150 words) on the benefits of lifelong learning.', 'Chấm theo rubric', {
    translationVi: 'Viết đoạn văn nghị luận 120–150 từ về lợi ích của học tập suốt đời.',
    whyCorrectVi: 'Đánh giá lập luận, dẫn chứng, liên kết văn bản và ngôn ngữ học thuật.',
  }, {rubric: [{id: 'w1', label: 'Hoàn thành nhiệm vụ', maxPoints: 0.75, descriptor: 'Đủ độ dài, lập luận thuyết phục'}, {id: 'w2', label: 'Mạch lạc & Liên kết', maxPoints: 0.75, descriptor: 'Chuyển ý tự nhiên'}, {id: 'w3', label: 'Từ vựng & Ngữ pháp', maxPoints: 0.5, descriptor: 'Đa dạng và chính xác'}]}),
];
