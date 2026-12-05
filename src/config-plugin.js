import fs from 'node:fs';
import path from 'node:path';

const isPlainObject = (v) =>
  Object.prototype.toString.call(v) === '[object Object]';

const deepMerge = (target, source, options = { array: 'replace' }) => {
  const { array } = options;

  // Only merge when both are plain objects
  if (isPlainObject(target) && isPlainObject(source)) {
    const result = { ...target };
    for (const key of Object.keys(source)) {
      const sv = source[key];
      if (sv === undefined) continue;              // skip undefined overrides
      const tv = target[key];
      if (isPlainObject(tv) && isPlainObject(sv)) {
        result[key] = deepMerge(tv, sv, options);  // recurse objects
      } else if (Array.isArray(tv) && Array.isArray(sv)) {
        result[key] = array === 'concat' ? [...tv, ...sv] : [...sv]; // array strategy
      } else {
        // primitives, functions, dates, arrays vs objects, or differing types -> replace
        result[key] = sv;
      }
    }
    return result;
  }
  // If source is a plain object but target isn't, or vice-versa, source wins
  if (source !== undefined) return isPlainObject(source) ? { ...source } : source;
  return isPlainObject(target) ? { ...target } : target;
}

const matchesExternal = (external, id, ...args) => {
  if (typeof external === 'function') return external(id, ...args);
  if (Array.isArray(external)) return external.some((test) => matchesExternal(test, id, ...args));
  if (typeof external === 'string') return id === external;
  if (external instanceof RegExp) return external.test(id);
  return false;
}

// An absolute URL such as /images/logo.svg in CSS is served by the web server from the web root at runtime.
// publicDir is disabled, because the build writes into the web root, so Vite cannot find such a file and
// warns that it "didn't resolve at build time". Marking it external keeps the URL as it is, without the warning.
// Only URLs that name an existing file in the web root are external: a missing file still gets the warning.
const createWebRootExternal = (webRoot) => (id) => {
  if (typeof id !== 'string' || !id.startsWith('/') || id.startsWith('//')) return false;
  let file;
  try {
    file = path.resolve(webRoot, '.' + decodeURI(id.split(/[?#]/)[0]));
  } catch {
    return false;
  }
  if (!file.startsWith(webRoot + path.sep)) return false;
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

const createConfigPlugin = ({ outDir, assetsDir, base, webRoot }) => {
  const defaultOptions = {
    publicDir: false,
    base,
    build: {
      manifest: true,
      outDir,
      assetsDir,
      cssCodeSplit: true,
      rollupOptions: {
        output: [
          {
            chunkFileNames: `[name].[hash].js`,
            entryFileNames: "[name].bundle.[hash].js",
            assetFileNames: "[name].bundle.[hash].[ext]",
          }
        ]
      }
    }
  };
  return {
    name: 'vite-plugin-f4-config',
    config(config) {
      const merged = deepMerge(
        defaultOptions,
        config,
        { array: 'replace' }
      );
      if (webRoot) {
        // Vite ignores rollupOptions of a plugin that sets rolldownOptions as well, so extend the one in use
        const options = merged.build.rolldownOptions ?? merged.build.rollupOptions;
        const userExternal = options.external;
        const fromWebRoot = createWebRootExternal(path.resolve(merged.root ?? process.cwd(), webRoot));
        options.external = userExternal === undefined
          ? fromWebRoot
          : (id, ...args) => matchesExternal(userExternal, id, ...args) || fromWebRoot(id);
      }
      return merged;
    }
  };
}

export default createConfigPlugin;