import React, { useMemo, useState } from "react";
import styles from "./UsageGuide.module.css";

const GUIDE_VIDEOS = [
  {
    id: "overview",
    category: "Bắt đầu",
    title: "Tổng quan giao diện và quy trình sử dụng",
    duration: "05:00",
    youtubeUrl: "",
    description: "Làm quen menu, tài khoản gửi, trạng thái server và cách chuyển giữa các chức năng chính.",
  },
  {
    id: "tool-login",
    category: "Tài khoản tool",
    title: "Đăng nhập tool và kiểm tra hạn dùng",
    duration: "03:30",
    youtubeUrl: "",
    description: "Hướng dẫn đăng nhập tài khoản được cấp, xem số ngày còn lại và cập nhật hồ sơ hiển thị.",
  },
  {
    id: "account-add",
    category: "Tài khoản Zalo",
    title: "Thêm tài khoản Zalo bằng QR hoặc cookie",
    duration: "06:20",
    youtubeUrl: "",
    description: "Thêm, chọn, đăng nhập lại và quản lý nhiều tài khoản Zalo dùng để chạy tác vụ.",
  },
  {
    id: "group-interaction",
    category: "Nhóm",
    title: "Tương tác nhóm: quét thành viên, kết bạn, nhắn tin",
    duration: "08:10",
    youtubeUrl: "",
    description: "Quét danh sách thành viên nhóm, chọn người nhận, cấu hình delay và chạy hàng loạt.",
  },
  {
    id: "group-join",
    category: "Nhóm",
    title: "Tham gia nhóm hàng loạt",
    duration: "04:40",
    youtubeUrl: "",
    description: "Nhập danh sách link nhóm, chọn tài khoản tham gia và theo dõi kết quả xử lý.",
  },
  {
    id: "group-search",
    category: "Nhóm",
    title: "Tìm kiếm nhóm theo từ khóa",
    duration: "04:15",
    youtubeUrl: "",
    description: "Tìm nhóm theo bộ lọc nguồn, lưu link nhóm phù hợp và chuyển sang các chức năng khác.",
  },
  {
    id: "invite-friends",
    category: "Nhóm",
    title: "Mời bạn bè vào nhóm",
    duration: "05:25",
    youtubeUrl: "",
    description: "Chọn nhóm đích, chọn danh sách bạn bè và chia đều thao tác theo từng tài khoản.",
  },
  {
    id: "invite-strangers",
    category: "Nhóm",
    title: "Mời người lạ vào nhóm",
    duration: "05:50",
    youtubeUrl: "",
    description: "Nhập hoặc lấy danh sách người dùng ngoài bạn bè, lọc trùng và gửi lời mời vào nhóm.",
  },
  {
    id: "message-phone",
    category: "Nhắn tin",
    title: "Nhắn tin theo số điện thoại",
    duration: "06:00",
    youtubeUrl: "",
    description: "Import số điện thoại, cấu hình nội dung, chống trùng và chạy gửi tin theo danh sách.",
  },
  {
    id: "message-friends",
    category: "Nhắn tin",
    title: "Nhắn tin theo danh sách bạn bè",
    duration: "05:35",
    youtubeUrl: "",
    description: "Tải bạn bè từ tài khoản Zalo, lọc người nhận và gửi tin theo kịch bản đã chuẩn bị.",
  },
  {
    id: "message-group",
    category: "Nhắn tin",
    title: "Nhắn tin theo thành viên nhóm",
    duration: "07:05",
    youtubeUrl: "",
    description: "Lấy nhóm, lấy thành viên, chọn người nhận và gửi tin nhắn theo từng tài khoản.",
  },
  {
    id: "chat-manager",
    category: "Tiện ích",
    title: "Quản lý nhắn tin và hội thoại",
    duration: "04:55",
    youtubeUrl: "",
    description: "Mở hội thoại, lọc nhãn, gửi tin nhanh và theo dõi tin nhắn mới trong tool.",
  },
];

const CATEGORIES = ["Tất cả", ...Array.from(new Set(GUIDE_VIDEOS.map((item) => item.category)))];

function getYoutubeEmbedUrl(url) {
  if (!url) return "";
  const match = String(url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/i);
  return match ? `https://www.youtube.com/embed/${match[1]}` : "";
}

export function UsageGuide() {
  const [category, setCategory] = useState("Tất cả");
  const [activeId, setActiveId] = useState(GUIDE_VIDEOS[0]?.id || "");

  const filteredVideos = useMemo(() => {
    if (category === "Tất cả") return GUIDE_VIDEOS;
    return GUIDE_VIDEOS.filter((item) => item.category === category);
  }, [category]);

  const activeVideo = GUIDE_VIDEOS.find((item) => item.id === activeId) || filteredVideos[0] || GUIDE_VIDEOS[0];
  const embedUrl = getYoutubeEmbedUrl(activeVideo?.youtubeUrl);

  const handleCategory = (nextCategory) => {
    setCategory(nextCategory);
    const first = nextCategory === "Tất cả"
      ? GUIDE_VIDEOS[0]
      : GUIDE_VIDEOS.find((item) => item.category === nextCategory);
    if (first) setActiveId(first.id);
  };

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div>
          <div className={styles.kicker}>Trung tâm hướng dẫn</div>
          <h1>Video hướng dẫn sử dụng tool</h1>
          <p>Các mục đã được chuẩn bị sẵn theo chức năng. Link YouTube đang để trống để bạn bổ sung sau.</p>
        </div>
        <div className={styles.summary}>
          <span>{GUIDE_VIDEOS.length}</span>
          <small>video</small>
        </div>
      </div>

      <div className={styles.filters}>
        {CATEGORIES.map((item) => (
          <button
            key={item}
            className={item === category ? styles.filterActive : ""}
            onClick={() => handleCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className={styles.layout}>
        <section className={styles.playerPanel}>
          <div className={styles.player}>
            {embedUrl ? (
              <iframe
                src={embedUrl}
                title={activeVideo.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className={styles.emptyPlayer}>
                <div className={styles.playMark}>▶</div>
                <strong>Chưa có link YouTube</strong>
                <span>Dán link vào trường <code>youtubeUrl</code> của mục này để hiển thị video.</span>
              </div>
            )}
          </div>
          <div className={styles.playerInfo}>
            <span className={styles.category}>{activeVideo.category}</span>
            <h2>{activeVideo.title}</h2>
            <p>{activeVideo.description}</p>
            <div className={styles.metaRow}>
              <span>Thời lượng dự kiến: {activeVideo.duration}</span>
              <span>{activeVideo.youtubeUrl ? "Đã có link" : "Đang chờ link"}</span>
            </div>
          </div>
        </section>

        <section className={styles.videoGrid}>
          {filteredVideos.map((item, index) => {
            const hasLink = Boolean(item.youtubeUrl);
            const isActive = item.id === activeVideo.id;
            return (
              <button
                key={item.id}
                className={`${styles.videoCard} ${isActive ? styles.videoCardActive : ""}`}
                onClick={() => setActiveId(item.id)}
              >
                <div className={styles.thumb}>
                  <span className={styles.step}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.thumbPlay}>▶</span>
                  <span className={styles.duration}>{item.duration}</span>
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.cardTop}>
                    <span>{item.category}</span>
                    <em className={hasLink ? styles.ready : styles.pending}>
                      {hasLink ? "Có link" : "Trống link"}
                    </em>
                  </div>
                  <strong>{item.title}</strong>
                  <p>{item.description}</p>
                </div>
              </button>
            );
          })}
        </section>
      </div>
    </div>
  );
}
