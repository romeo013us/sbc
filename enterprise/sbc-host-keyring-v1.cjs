'use strict';

const fs = require('node:fs');
const path = require('node:path');

const OPEN_FLAGS = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;

function codedError(code, message = code) {
  const error = new Error(message);
  error.code = code;
  error.error = code;
  return error;
}

function isInsideDirectory(targetPath, rootPath) {
  const target = path.resolve(targetPath);
  const root = path.resolve(rootPath);
  return target === root || target.startsWith(root + path.sep);
}

function createHostFileKeyRing({ versionToPathMap, forbiddenRoots, expectedUid } = {}) {
  if (!versionToPathMap || typeof versionToPathMap !== 'object' || Array.isArray(versionToPathMap)) {
    throw codedError('SBC_KEYRING_MAP_REQUIRED');
  }
  if (!Array.isArray(forbiddenRoots) || forbiddenRoots.length === 0) {
    throw codedError('SBC_KEYRING_FORBIDDEN_ROOTS_REQUIRED');
  }
  if (typeof fs.constants.O_NOFOLLOW !== 'number' || fs.constants.O_NOFOLLOW === 0) {
    throw codedError('SBC_KEYRING_NOFOLLOW_UNAVAILABLE');
  }

  const ownerUid = Number.isInteger(expectedUid)
    ? expectedUid
    : (typeof process.geteuid === 'function' ? process.geteuid() : null);
  if (ownerUid === null) throw codedError('SBC_KEYRING_UID_UNAVAILABLE');

  const resolvedForbiddenRoots = forbiddenRoots.map((root) => {
    if (typeof root !== 'string' || !root.trim()) {
      throw codedError('SBC_KEYRING_FORBIDDEN_ROOT_INVALID');
    }
    return fs.realpathSync(path.resolve(root));
  });

  const resolvedPaths = new Map();
  for (const [version, configuredPath] of Object.entries(versionToPathMap)) {
    if (!version || typeof configuredPath !== 'string' || !configuredPath.trim()) {
      throw codedError('SBC_KEY_FILE_PATH_INVALID');
    }
    resolvedPaths.set(version, path.resolve(configuredPath));
  }

  return function keyRing(encryptionKeyVersion) {
    const configuredPath = resolvedPaths.get(encryptionKeyVersion);
    if (!configuredPath) return null;

    let fd;
    try {
      const before = fs.lstatSync(configuredPath);
      if (before.isSymbolicLink() || !before.isFile()) {
        throw codedError('SBC_KEY_FILE_NOT_REGULAR');
      }

      fd = fs.openSync(configuredPath, OPEN_FLAGS);
      const opened = fs.fstatSync(fd);
      if (!opened.isFile()) throw codedError('SBC_KEY_FILE_NOT_REGULAR');
      if (opened.size !== 32) throw codedError('SBC_KEY_FILE_INVALID_LENGTH');
      if (opened.uid !== ownerUid) throw codedError('SBC_KEY_FILE_OWNER_MISMATCH');
      if ((opened.mode & 0o777) !== 0o600) {
        throw codedError('SBC_KEY_FILE_PERMISSIONS_INVALID');
      }

      const realKeyPath = fs.realpathSync(configuredPath);
      const realPathStat = fs.statSync(realKeyPath);
      if (realPathStat.dev !== opened.dev || realPathStat.ino !== opened.ino) {
        throw codedError('SBC_KEY_FILE_PATH_CHANGED');
      }
      for (const forbiddenRoot of resolvedForbiddenRoots) {
        if (isInsideDirectory(realKeyPath, forbiddenRoot)) {
          throw codedError('SBC_KEY_FILE_INSIDE_FORBIDDEN_DIR');
        }
      }

      const key = Buffer.alloc(32);
      if (fs.readSync(fd, key, 0, key.length, 0) !== key.length) {
        key.fill(0);
        throw codedError('SBC_KEY_FILE_INVALID_LENGTH');
      }
      return key;
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  };
}

module.exports = Object.freeze({ createHostFileKeyRing });
