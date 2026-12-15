const fs = require("fs");
const path = require("path");
const { Storage } = require("@google-cloud/storage");

const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7;
const uploadUrlPattern = /\/upload\/([^?#]+)/i;

let storageClient = null;

const sanitizeSegment = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, "-")
    .replace(/\/+/g, "/")
    .replace(/^-+|-+$/g, "");

const getBackendBaseUrl = (req) => {
  const configuredBaseUrl = String(
    process.env.BACKEND_BASE_URL || process.env.BASE_URL || ""
  ).trim();
  if (configuredBaseUrl) {
    return configuredBaseUrl.replace(/\/+$/, "");
  }

  if (req?.protocol && typeof req.get === "function") {
    return `${req.protocol}://${req.get("host")}`;
  }

  return "";
};

const deleteTempUploadFile = async (filePath = "") => {
  if (!filePath) return;

  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Temporary upload cleanup failed.", {
        message: error?.message || "Unknown cleanup error",
        filePath,
      });
    }
  }
};

const buildLocalFileUrl = (req, file) => {
  if (!file?.filename) return "";
  const baseUrl = getBackendBaseUrl(req);
  return baseUrl ? `${baseUrl}/upload/${file.filename}` : `/upload/${file.filename}`;
};

const getGcsConfig = () => ({
  projectId: String(
    process.env.GCS_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || ""
  ).trim(),
  bucket: String(
    process.env.GCS_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || ""
  ).trim(),
  baseFolder: sanitizeSegment(process.env.GCS_FOLDER || "loan-media"),
  keyFilename: String(process.env.GCS_KEYFILE || process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim(),
});

const isCloudStorageEnabled = () => Boolean(getGcsConfig().bucket);

const getStorageClient = () => {
  if (storageClient) {
    return storageClient;
  }

  const config = getGcsConfig();
  const options = {};

  if (config.projectId) {
    options.projectId = config.projectId;
  }

  if (config.keyFilename) {
    options.keyFilename = config.keyFilename;
  }

  storageClient = new Storage(options);
  return storageClient;
};

const getBucket = () => {
  const config = getGcsConfig();
  if (!config.bucket) return null;
  return getStorageClient().bucket(config.bucket);
};

const buildObjectPath = (file, folder = "general") => {
  const extension = path.extname(file?.originalname || file?.filename || "").toLowerCase();
  const basename = path.basename(file?.filename || `${Date.now()}${extension}`, extension);
  const safeFolder = sanitizeSegment(folder || "general");
  const config = getGcsConfig();

  return `${config.baseFolder}/${safeFolder}/${Date.now()}-${basename}${extension}`;
};

const buildStoredGcsUrl = (objectPath = "") => {
  const config = getGcsConfig();
  if (!config.bucket || !objectPath) return "";
  return `https://storage.googleapis.com/${config.bucket}/${objectPath}`;
};

const uploadFileToGcs = async ({ file, folder = "general" }) => {
  if (!file?.path || !isCloudStorageEnabled()) {
    return "";
  }

  const bucket = getBucket();
  if (!bucket) {
    return "";
  }

  const objectPath = buildObjectPath(file, folder);
  await bucket.upload(file.path, {
    destination: objectPath,
    resumable: false,
    metadata: {
      contentType: file.mimetype || "application/octet-stream",
      cacheControl: "private, max-age=3600",
    },
  });

  return buildStoredGcsUrl(objectPath);
};

const uploadBufferToCloud = async ({
  buffer,
  filename = "",
  originalName = "",
  mimetype = "",
  folder = "general",
}) => {
  if (!buffer || !isCloudStorageEnabled()) {
    return "";
  }

  const bucket = getBucket();
  if (!bucket) {
    return "";
  }

  const uploadTarget = {
    filename: filename || `${Date.now()}`,
    originalname: originalName || filename || `${Date.now()}`,
  };
  const objectPath = buildObjectPath(uploadTarget, folder);
  const gcsFile = bucket.file(objectPath);

  await gcsFile.save(buffer, {
    resumable: false,
    contentType: mimetype || "application/octet-stream",
    metadata: {
      cacheControl: "private, max-age=3600",
    },
  });

  return buildStoredGcsUrl(objectPath);
};

const normalizeMediaValue = (value = "") => String(value || "").trim().replace(/\\/g, "/");
const extractUploadFilename = (value = "") => {
  const match = normalizeMediaValue(value).match(uploadUrlPattern);
  return match ? decodeURIComponent(match[1]) : "";
};

const hasImageLikeExtension = (value = "") =>
  /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(String(value || "").trim());

const buildStoredLocalUrl = (req, value = "") => {
  const normalized = normalizeMediaValue(value);
  if (!normalized) return "";
  const uploadFilename = extractUploadFilename(normalized);
  const baseUrl = getBackendBaseUrl(req);

  if (uploadFilename) {
    return baseUrl
      ? `${baseUrl}/upload/${encodeURIComponent(uploadFilename)}`
      : `/upload/${encodeURIComponent(uploadFilename)}`;
  }

  if (normalized.startsWith("/upload/")) {
    return baseUrl ? `${baseUrl}${normalized}` : normalized;
  }

  if (normalized.startsWith("upload/")) {
    return baseUrl ? `${baseUrl}/${normalized}` : `/${normalized}`;
  }

  if (hasImageLikeExtension(normalized) && !normalized.includes("/")) {
    return baseUrl ? `${baseUrl}/upload/${normalized}` : `/upload/${normalized}`;
  }

  return "";
};

const extractGcsObjectPath = (value = "") => {
  const normalized = normalizeMediaValue(value);
  const config = getGcsConfig();
  if (!normalized || !config.bucket) return "";

  if (normalized.startsWith(`${config.baseFolder}/`)) {
    return normalized;
  }

  if (normalized.startsWith(`gs://${config.bucket}/`)) {
    return normalized.slice(`gs://${config.bucket}/`.length);
  }

  if (/^https?:\/\//i.test(normalized)) {
    try {
      const parsed = new URL(normalized);
      const host = parsed.hostname.toLowerCase();

      if (host === "storage.googleapis.com") {
        const parts = parsed.pathname.replace(/^\/+/, "").split("/");
        if (parts[0] === config.bucket) {
          return decodeURIComponent(parts.slice(1).join("/"));
        }
      }

      if (host === "firebasestorage.googleapis.com") {
        const match = parsed.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)$/i);
        if (match && match[1] === config.bucket) {
          return decodeURIComponent(match[2]);
        }
      }

      if (host === "storage.cloud.google.com") {
        const parts = parsed.pathname.replace(/^\/+/, "").split("/");
        if (parts[0] === config.bucket) {
          return decodeURIComponent(parts.slice(1).join("/"));
        }
      }
    } catch (error) {
      return "";
    }
  }

  return "";
};

const createSignedGcsUrl = async (value = "") => {
  const objectPath = extractGcsObjectPath(value);
  if (!objectPath || !isCloudStorageEnabled()) {
    return "";
  }

  const bucket = getBucket();
  if (!bucket) {
    return "";
  }

  const [signedUrl] = await bucket.file(objectPath).getSignedUrl({
    version: "v4",
    action: "read",
    expires: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
  });

  return signedUrl || "";
};

const resolveStoredFileUrl = async (req, value = "") => {
  const normalized = normalizeMediaValue(value);
  if (!normalized) return "";

  const localUrl = buildStoredLocalUrl(req, normalized);
  if (localUrl) {
    return localUrl;
  }

  try {
    const signedUrl = await createSignedGcsUrl(normalized);
    if (signedUrl) {
      return signedUrl;
    }
  } catch (error) {
    console.error("GCS signed URL generation failed, falling back to stored value.", {
      message: error?.message || "Unknown signed URL error",
      value: normalized,
    });
  }

  return /^https?:\/\//i.test(normalized) ? encodeURI(normalized) : normalized;
};

const resolveUserMediaUrls = async (req, user = {}) => {
  const record =
    user && typeof user.toObject === "function" ? user.toObject() : JSON.parse(JSON.stringify(user || {}));

  if (!record || typeof record !== "object") {
    return record;
  }

  record.userImage = await resolveStoredFileUrl(req, record.userImage || "");

  if (record.IDinfo && typeof record.IDinfo === "object") {
    record.IDinfo = {
      ...record.IDinfo,
      idFront: await resolveStoredFileUrl(req, record.IDinfo.idFront || ""),
      idBack: await resolveStoredFileUrl(req, record.IDinfo.idBack || ""),
    };
  }

  if (Array.isArray(record?.loan?.loans)) {
    record.loan = {
      ...record.loan,
      loans: await Promise.all(
        record.loan.loans.map(async (loan) => ({
          ...loan,
          facialRecog: await resolveStoredFileUrl(req, loan?.facialRecog || ""),
        }))
      ),
    };
  }

  return record;
};

const uploadLocalFilePathToCloud = async ({
  filePath = "",
  originalName = "",
  mimetype = "",
  folder = "general",
}) => {
  if (!filePath || !isCloudStorageEnabled()) {
    return "";
  }

  const resolvedPath = path.resolve(filePath);
  const file = {
    path: resolvedPath,
    filename: path.basename(resolvedPath),
    originalname: originalName || path.basename(resolvedPath),
    mimetype,
  };

  return uploadFileToGcs({ file, folder });
};

const resolveUploadedFileUrl = async (
  req,
  file,
  folder = "general",
  { requireCloudStorage = false, requireSupabase = false } = {}
) => {
  const requireCloud = requireCloudStorage || requireSupabase;
  const localUrl = buildLocalFileUrl(req, file);

  if (!file?.path) {
    return localUrl;
  }

  try {
    if (requireCloud && !isCloudStorageEnabled()) {
      throw new Error("Google Cloud Storage is not configured for persistent uploads.");
    }

    const cloudUrl = await uploadFileToGcs({ file, folder });

    if (cloudUrl) {
      await deleteTempUploadFile(file.path);
      return cloudUrl;
    }

    if (requireCloud) {
      throw new Error("Cloud upload completed without returning a stored file URL.");
    }

    return localUrl;
  } catch (error) {
    if (requireCloud) {
      await deleteTempUploadFile(file.path);
      throw error;
    }

    console.error("GCS upload failed, falling back to local file URL.", {
      message: error?.message || "Unknown upload error",
      bucket: getGcsConfig().bucket,
      filename: file?.filename || "",
      folder,
    });
    return localUrl;
  }
};

module.exports = {
  buildLocalFileUrl,
  isCloudStorageEnabled,
  isSupabaseStorageEnabled: isCloudStorageEnabled,
  resolveUploadedFileUrl,
  resolveStoredFileUrl,
  resolveUserMediaUrls,
  uploadBufferToCloud,
  uploadBufferToSupabase: uploadBufferToCloud,
  uploadLocalFilePathToCloud,
  uploadLocalFilePathToSupabase: uploadLocalFilePathToCloud,
};
