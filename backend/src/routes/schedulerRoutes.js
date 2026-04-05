import { Router } from "express";

const router = Router();

// Lấy danh sách jobs của user
router.get("/:uid", (req, res) => {
  const scheduler = req.app.get("schedulerService");
  const jobs = scheduler.getJobs(req.params.uid);
  res.json({ success: true, jobs });
});

// Tạo job mới
router.post("/", (req, res) => {
  const scheduler = req.app.get("schedulerService");
  const { uid, ...jobData } = req.body;
  if (!uid) return res.status(400).json({ success: false, error: "Thiếu uid" });
  const job = scheduler.createJob(uid, jobData);
  res.json({ success: true, job });
});

// Xóa job
router.delete("/:uid/:jobId", (req, res) => {
  const scheduler = req.app.get("schedulerService");
  const ok = scheduler.deleteJob(req.params.uid, req.params.jobId);
  res.json({ success: ok });
});

// Tạm dừng job
router.post("/:uid/:jobId/pause", (req, res) => {
  const scheduler = req.app.get("schedulerService");
  const ok = scheduler.pauseJob(req.params.uid, req.params.jobId);
  res.json({ success: ok });
});

// Tiếp tục job
router.post("/:uid/:jobId/resume", (req, res) => {
  const scheduler = req.app.get("schedulerService");
  const ok = scheduler.resumeJob(req.params.uid, req.params.jobId);
  res.json({ success: ok });
});

export { router as schedulerRoutes };
