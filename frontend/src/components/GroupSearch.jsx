import { useState } from "react";
import axios from "axios";
import "./GroupSearch.css";

function GroupSearch() {
  const [keyword, setKeyword] = useState(
    "chat.zalo.me/g/"
  );

  const [loading, setLoading] =
    useState(false);

  const [groups, setGroups] = useState([]);

  const searchGroups = async () => {
    try {
      setLoading(true);

      const res = await axios.get(
        `http://localhost:3000/api/group-search/google?keyword=${keyword}`
      );

      setGroups(res.data.zaloLinks);
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="group-search-page">
      <div className="overlay"></div>

      <div className="search-container">
        <div className="header">
          <h1>TOOL QUÉT NHÓM ZALO</h1>

          <p>
            Quét link nhóm Zalo từ
            Google/Facebook
          </p>
        </div>

        <div className="search-box">
          <input
            type="text"
            placeholder="Nhập từ khóa..."
            value={keyword}
            onChange={(e) =>
              setKeyword(e.target.value)
            }
          />

          <button onClick={searchGroups}>
            {loading
              ? "Đang quét..."
              : "Quét nhóm"}
          </button>
        </div>

        <div className="stats">
          <div className="card">
            <span>Tổng nhóm</span>
            <h2>{groups.length}</h2>
          </div>

          <div className="card">
            <span>Trạng thái</span>
            <h2>
              {loading
                ? "Đang chạy"
                : "Sẵn sàng"}
            </h2>
          </div>
        </div>

        <div className="group-list">
          {groups.length === 0 &&
            !loading && (
              <div className="empty">
                Chưa có dữ liệu
              </div>
            )}

          {groups.map((link, index) => (
            <div
              className="group-item"
              key={index}
            >
              <div className="group-info">
                <h3>
                  Nhóm Zalo #{index + 1}
                </h3>

                <p>{link}</p>
              </div>

              <a
                href={link}
                target="_blank"
                rel="noreferrer"
              >
                Mở nhóm
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default GroupSearch;