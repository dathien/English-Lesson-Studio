import React from 'react';
import {
  BookOpen,
  FileDown,
  FileUp,
  Headphones,
  Layers,
  Mic,
  MonitorPlay,
  PenTool,
  WifiOff,
} from 'lucide-react';

export const GuideView: React.FC = () => {
  const sections = [
    {
      icon: FileUp,
      title: '01. Tải tài liệu Word, PDF hoặc ảnh chụp thành bài trình chiếu',
      steps: [
        'Tại Trang chủ, kéo thả tệp Word (.docx), PDF hoặc chọn cùng lúc nhiều ảnh JPG/PNG/WebP.',
        'Chọn cấp học, khối lớp (lớp 1–12) và kỹ năng giảng dạy (hoặc để hệ thống tự nhận diện).',
        'Ở Bước 3 (Kiểm tra nội dung), rà soát các câu được đánh dấu "Cần kiểm tra", kiểm tra phần chữ gạch chân phát âm và đáp án trước khi nhấn "Tạo bài trình chiếu".',
        'Với tệp Word (.docx), phần chữ gạch chân và đoạn văn đọc hiểu gốc được giữ nguyên trực tiếp ngay trên thiết bị.',
      ],
    },
    {
      icon: Layers,
      title: '02. Biên tập bài giảng 3 khung trực quan',
      steps: [
        'Cột trái: Thêm slide theo mẫu kỹ năng, nhân bản, xóa và kéo thả thay đổi thứ tự slide.',
        'Khung giữa: Sửa trực tiếp tiêu đề, hướng dẫn và xem trước nội dung slide ngay lập tức.',
        'Cột phải: Công cụ chỉnh sửa thay đổi theo từng đối tượng đang chọn (Slide, Câu hỏi, Bài đọc, Âm thanh, Từ vựng IPA, Speaking, Writing, Ảnh/Video).',
        'Sử dụng Hoàn tác (Undo) / Làm lại (Redo) và bấm "Lưu bài" để lưu bài giảng trực tiếp trên thiết bị.',
      ],
    },
    {
      icon: MonitorPlay,
      title: '03. Trình chiếu tương tác 16:9 trên máy chiếu & TV',
      steps: [
        'Sử dụng phím mũi tên Trái / Phải hoặc nút Previous / Next để chuyển slide.',
        'Đáp án chỉ hiển thị khi giáo viên chủ động bấm "Check Answer", "Show Answer" hoặc "Show Explanation".',
        'Chuyển nhanh chế độ "Máy chiếu tương phản cao" hoặc tăng cỡ chữ A+ khi dạy phòng rộng.',
        'Mở đồng hồ Timer cho hoạt động thảo luận nhóm và bật Ghi chú để xem gợi ý giảng dạy.',
      ],
    },
    {
      icon: Headphones,
      title: '04. Dạy học đủ 4 kỹ năng & Vocabulary – Grammar – Pronunciation',
      steps: [
        'Listening: Mở bài mẫu nghe trực tiếp; hỗ trợ đủ 3 nguồn âm thanh (Bài nghe có sẵn, Tải âm thanh MP3/WAV riêng, Tạo giọng đọc Anh-Anh/Anh-Mỹ từ transcript), tốc độ 0.8× / 1× / 1.15×, ẩn/hiện transcript và đồng bộ mốc thời gian câu hỏi.',
        'Speaking: Luyện phát âm theo IPA, ghi âm giọng nói bằng micro, nghe lại bản ghi và chấm theo 6 tiêu chí (Pronunciation, Fluency, Vocabulary, Grammar, Interaction, Task Achievement).',
        'Reading: Đoạn văn gốc giữ nguyên bên trái (có chế độ mở rộng và tô sáng dẫn chứng), câu hỏi đi kèm bên phải.',
        'Writing: Khung soạn thảo đếm từ tự động, gợi ý dàn ý, lưu bài viết trên thiết bị và hỗ trợ nhận xét ngữ pháp, từ vựng.',
      ],
    },
    {
      icon: FileDown,
      title: '05. Xuất Word, PDF, PowerPoint & Sao lưu dự án',
      steps: [
        'Xuất Word (.docx): Giữ nguyên đoạn văn, đánh số câu hỏi, gạch chân phát âm và kèm bảng đáp án cuối trang.',
        'Xuất PowerPoint (.pptx): Khổ 16:9 kèm nội dung, hình ảnh và ghi chú đáp án trong Presenter Notes. Các hoạt động tương tác trực tiếp (kéo thả, ghi âm) hoạt động đầy đủ khi trình chiếu trên ứng dụng web.',
        'Xuất PDF / In bài tập: Tạo bản in A4 rõ nét trực tiếp từ trình duyệt.',
        'Sao lưu / Nhập tệp dự án (.ess.json) để chia sẻ bài giảng giữa các máy tính của tổ chuyên môn.',
      ],
    },
    {
      icon: WifiOff,
      title: '06. Cài đặt ứng dụng & Dạy học ngoại tuyến (Offline)',
      steps: [
        'Bấm nút "Cài đặt ứng dụng" trên thanh công cụ hoặc trong Cài đặt để cài lên Windows / macOS qua Chrome hoặc Edge.',
        'Khi lớp học không có mạng: mở bài đã lưu, chỉnh sửa, trình chiếu 16:9, làm bài tập tương tác, phát âm thanh đã gắn và ghi âm đều hoạt động bình thường.',
        'Các tính năng cần kết nối mạng (nhận diện ảnh chụp/PDF scan, tạo tệp giọng đọc WAV trực tuyến) sẽ tự thông báo khi thiết bị ngoại tuyến.',
      ],
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
          Hướng dẫn sử dụng English Lesson Studio
        </h1>
        <p className="text-base text-[#475569] mt-1.5">
          Quy trình thao tác nhanh, trực quan dành cho giáo viên Tiếng Anh THPT lớp 10, 11, 12.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <section
              key={sec.title}
              className="edtech-card rounded-[18px] border border-slate-200/90 bg-white p-6 space-y-3.5 shadow-[0_4px_18px_-6px_rgba(15,23,42,0.06)]"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-bold text-lg text-[#0F172A] leading-snug pt-0.5">{sec.title}</h2>
              </div>
              <ul className="list-disc pl-5 space-y-2 text-[15px] text-[#475569] leading-relaxed">
                {sec.steps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="rounded-[18px] border border-slate-200/90 bg-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 text-[15px] text-[#0F172A] shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <span>
            Phím tắt khi trình chiếu: <strong className="font-mono-tabular text-[#2563EB]">← / →</strong> chuyển slide ·{' '}
            <strong className="font-mono-tabular text-[#2563EB]">Esc</strong> thoát chế độ trình chiếu.
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-[#475569]">
          <Mic className="w-4 h-4 text-[#2563EB]" />
          <PenTool className="w-4 h-4 text-[#10B981]" />
          <span>Tương thích máy tính, bảng tương tác, máy chiếu &amp; điện thoại</span>
        </div>
      </div>
    </div>
  );
};
