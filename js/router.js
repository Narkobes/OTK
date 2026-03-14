// ===========================================
// router.js — Hash-роутер с guard'ами ролей
// ===========================================

import { getSession } from './store.js';

const routes = [];
let notFoundHandler = null;

export function addRoute(pattern, handler, requiredRole) {
  routes.push({ pattern, handler, requiredRole });
}

export function setNotFound(handler) {
  notFoundHandler = handler;
}

export function navigate(hash) {
  if (getCurrentHash() === hash) {
    handleRoute();
  } else {
    window.location.hash = hash;
  }
}

export function getCurrentHash() {
  return window.location.hash.slice(1) || '/login';
}

function matchRoute(path) {
  for (const route of routes) {
    const params = matchPattern(route.pattern, path);
    if (params !== null) return { route, params };
  }
  return null;
}

function matchPattern(pattern, path) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = path.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;

  const params = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (patternParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

export function handleRoute() {
  const fullPath = getCurrentHash();
  const [path, queryString] = fullPath.split('?');
  const session = getSession();
  const match = matchRoute(path);

  // Parse query params and merge into match params
  if (match && queryString) {
    queryString.split('&').forEach(pair => {
      const [key, val] = pair.split('=');
      if (key) match.params[decodeURIComponent(key)] = decodeURIComponent(val || '');
    });
  }

  if (!match) {
    if (notFoundHandler) notFoundHandler();
    else navigate('/login');
    return;
  }

  const { route, params } = match;

  // Guard: require login
  if (route.requiredRole && !session) {
    navigate('/login');
    return;
  }

  // Guard: require specific role (supports string or array of roles)
  if (route.requiredRole && route.requiredRole !== 'any') {
    const allowed = Array.isArray(route.requiredRole) ? route.requiredRole : [route.requiredRole];
    if (!allowed.includes(session.role)) {
      navigate('/dashboard');
      return;
    }
  }

  route.handler(params);
}

export function startRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}
