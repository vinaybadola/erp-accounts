'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  Eye,
  FileSearch,
  History,
  Loader2,
  RotateCcw,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { API_BACKEND_URL } from '@/config/getEnvVariables';
import { API_ENDPOINTS } from '@/constants/api';
import { ROUTES } from '@/constants/routes';
import Pagination from '@/shared/ui/pagination/Pagination';
import { getYearOptions } from '../shared/constants';
import { formatDateDisplay, formatINR } from '../shared/buildListParams/utils';
import { formatDateTime } from '@/common/dateFormat';

const DEFAULT_LIMIT = 100;
const SEARCH_DEBOUNCE_MS = 400;

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

const TABLE_HEADINGS = [
  'Order ID',
  'Customer company',
  'Sale entity',
  'Order type',
  'Product',
  'Capacity',
  'Per mb monthly rate',
  'PCD date',
  'Grand total',
  'Approval',
  'Approval Actor',
  'Actions',
];

// NOTE: values are sent to the API as `action` – kept identical to the previous implementation.
const ACTION_META = {
  APPROVE: { noun: 'approval', verb: 'approve', done: 'approved' },
  REJECT: { noun: 'rejection', verb: 'reject', done: 'rejected' },
};

const STATUS_STYLES = {
  PENDING: { chip: 'bg-amber-50 text-amber-700 ring-amber-600/20', dot: 'bg-amber-500' },
  APPROVED: { chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },
  REJECTED: { chip: 'bg-rose-50 text-rose-700 ring-rose-600/20', dot: 'bg-rose-500' },
};

const ORDER_TYPE_STYLES = {
  'NEW-ORDER': 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  UPGRADE: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  DOWNGRADE: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  TERMINATION: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

const AVATAR_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
  'bg-violet-100 text-violet-700',
];

const getInitials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase() || '?';

const getAvatarColor = (name = '') => {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Highlights the searched text inside a cell value. */
const Highlight = ({ text, query }) => {
  const value = text == null || text === '' ? '–' : String(text);
  if (!query || value === '–') return value;
  const parts = value.split(new RegExp(`(${escapeRegExp(query)})`, 'gi'));
  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark key={index} className="rounded bg-yellow-200/80 px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      <React.Fragment key={index}>{part}</React.Fragment>
    )
  );
};

const StatusBadge = ({ status }) => {
  const style = STATUS_STYLES[status] || { chip: 'bg-gray-50 text-gray-600 ring-gray-500/20', dot: 'bg-gray-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${style.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {status ? status.charAt(0) + status.slice(1).toLowerCase() : 'Unknown'}
    </span>
  );
};

const RUN_STATUS_STYLES = {
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  FAILED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  PENDING: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  PROCESSING: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  PAID: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  SKIPPED: 'bg-amber-50 text-amber-700 ring-amber-600/20',
};

const RunStatusBadge = ({ status }) => (
  <Chip className={RUN_STATUS_STYLES[status] || 'bg-slate-50 text-slate-600 ring-slate-500/20'}>
    {status || 'Unknown'}
  </Chip>
);

const formatBillingMonth = (month, year) => {
  if (!month || !year) return '–';
  return new Date(Number(year), Number(month) - 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
};

const Chip = ({ children, className = 'bg-slate-50 text-slate-700 ring-slate-500/20' }) => (
  <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${className}`}>
    {children}
  </span>
);

const IconButton = ({ label, onClick, className, children }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={onClick}
    className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${className}`}
  >
    {children}
  </button>
);

const SkeletonRows = () =>
  Array.from({ length: 8 }).map((_, row) => (
    <tr key={row}>
      {TABLE_HEADINGS.map((heading, col) => (
        <td key={heading} className="px-4 py-4">
          <div
            className="h-3.5 animate-pulse rounded bg-slate-100"
            style={{ width: `${col === 1 ? 85 : 45 + ((row + col) % 4) * 12}%` }}
          />
        </td>
      ))}
    </tr>
  ));

const SelfUseOrdersComp = () => {
  const router = useRouter();
  const searchInputRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const runHistoryRequestRef = useRef(0);

  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: DEFAULT_LIMIT, total: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [approvalStatus, setApprovalStatus] = useState('');
  const [searchInput, setSearchInput] = useState(''); // what the user sees while typing (instant)
  const [search, setSearch] = useState(''); // committed value that drives the API (debounced)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [runHistory, setRunHistory] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchOrders = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');

      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        year: String(year),
        self: 'true',
      });
      if (approvalStatus) params.set('selfApprovalStatus', approvalStatus);
      if (search) params.set('search', search);

      try {
        const response = await fetch(
          `${API_BACKEND_URL}${API_ENDPOINTS.customers.billing.readyOrder.all}?${params.toString()}`,
          { credentials: 'include', ...(signal ? { signal } : {}) }
        );
        const json = await response.json();
        if (!response.ok || json.success === false) {
          throw new Error(json.message || `Failed to load orders (${response.status})`);
        }

        const payload = json.data;
        const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setOrders(rows);
        setPagination(
          payload?.pagination || json.pagination || { page, limit, total: rows.length }
        );
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message || 'Failed to load self use orders');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [approvalStatus, limit, page, search, year]
  );

  // Every new request aborts the previous in-flight one, so slow stale responses can never overwrite fresh ones.
  useEffect(() => {
    const controller = new AbortController();
    fetchOrders(controller.signal);
    return () => controller.abort();
  }, [fetchOrders]);

  // Clear any pending debounce timer on unmount.
  useEffect(() => () => clearTimeout(debounceTimerRef.current), []);

  // "/" focuses the search box (like GitHub / Linear).
  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const commitSearch = useCallback((value) => {
    const next = value.trim();
    setSearch((prev) => {
      if (prev === next) return prev; // identical query → no state change → no refetch
      setPage(1);
      return next;
    });
  }, []);

  const handleSearchChange = (event) => {
    const value = event.target.value;
    setSearchInput(value);
    clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => commitSearch(value), SEARCH_DEBOUNCE_MS);
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Enter') {
      clearTimeout(debounceTimerRef.current);
      commitSearch(searchInput); // skip the wait when the user explicitly submits
    } else if (event.key === 'Escape') {
      clearSearch();
    }
  };

  const clearSearch = () => {
    clearTimeout(debounceTimerRef.current);
    setSearchInput('');
    commitSearch('');
    searchInputRef.current?.focus();
  };

  const updateFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const openDetails = (order) => {
    router.push(`${ROUTES.customers.billing.pcdClosure.view}?pcdId=${encodeURIComponent(order._id)}`);
  };

  const openRunHistory = async (order) => {
    const requestId = runHistoryRequestRef.current + 1;
    runHistoryRequestRef.current = requestId;

    console.log('order', order);

    if (!order._id) {
      setRunHistory({ order, runs: [], loading: false, error: 'Billing read ID is not available for this order.' });
      return;
    }

    setRunHistory({ order, runs: [], loading: true, error: '' });
    try {
      const response = await fetch(
        `${API_BACKEND_URL}${API_ENDPOINTS.customers.billing.readyOrder.selfApproval}/${encodeURIComponent(order._id)}/runs`,
        { credentials: 'include' }
      );
      const json = await response.json();
      if (!response.ok || json.success === false) {
        throw new Error(json.message || `Failed to load runs (${response.status})`);
      }

      if (requestId !== runHistoryRequestRef.current) return;
      setRunHistory({
        order,
        runs: Array.isArray(json.data?.runs) ? json.data.runs : [],
        approvalStatus: json.data?.selfApprovalStatus,
        loading: false,
        error: '',
      });
    } catch (requestError) {
      if (requestId !== runHistoryRequestRef.current) return;
      setRunHistory({
        order,
        runs: [],
        loading: false,
        error: requestError.message || 'Failed to load billing runs.',
      });
    }
  };

  const closeRunHistory = useCallback(() => {
    runHistoryRequestRef.current += 1;
    setRunHistory(null);
  }, []);

  const submitDecision = async () => {
    if (!confirmation || submitting) return;
    const meta = ACTION_META[confirmation.action];
    setSubmitting(true);
    try {
      const response = await fetch(
        `${API_BACKEND_URL}${API_ENDPOINTS.customers.billing.readyOrder.selfApproval}/${encodeURIComponent(confirmation.order._id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action: confirmation.action }),
        }
      );
      const json = await response.json();
      if (!response.ok || json.success === false) {
        throw new Error(json.message || `Failed to ${meta.verb} order`);
      }

      toast.success(`Order ${meta.done} successfully`);
      setConfirmation(null);
      await fetchOrders();
    } catch (requestError) {
      toast.error(requestError.message || 'Failed to update order approval');
    } finally {
      setSubmitting(false);
    }
  };

  // Close the confirm dialog with Escape.
  useEffect(() => {
    if (!confirmation) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) setConfirmation(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmation, submitting]);

  useEffect(() => {
    if (!runHistory) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeRunHistory();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeRunHistory, runHistory]);

  const totalCount = pagination.total ?? orders.length;
  const isTyping = searchInput.trim() !== search; // debounce window still open
  const isInitialLoad = loading && orders.length === 0;
  const hasFilters = Boolean(search || approvalStatus);
  const confirmMeta = confirmation ? ACTION_META[confirmation.action] : null;

  const resultLabel = useMemo(() => {
    if (search) return `${totalCount} result${totalCount === 1 ? '' : 's'} for “${search}”`;
    return `${totalCount} order${totalCount === 1 ? '' : 's'}`;
  }, [search, totalCount]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:px-8 md:py-6">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Self use orders</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Review and approve self-use orders for the monthly auto payment adjustment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchOrders()}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RotateCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {/* Toolbar */}
      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm md:p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative min-w-64 flex-1 md:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              spellCheck={false}
              value={searchInput}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search order ID, company, entity…"
              aria-label="Search self use orders"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-20 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-100"
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {(isTyping || (loading && search)) && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
              {searchInput ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="hidden rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-400 sm:block">
                  /
                </kbd>
              )}
            </div>
          </div>

          {/* Status segmented control */}
          <div role="tablist" aria-label="Approval status" className="inline-flex rounded-xl bg-slate-100 p-1">
            {STATUS_TABS.map((tab) => {
              const active = approvalStatus === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => updateFilter(setApprovalStatus, tab.value)}
                  className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Year + count */}
          <div className="ml-auto flex items-center gap-4">
            <select
              value={year}
              onChange={(event) => updateFilter(setYear, Number(event.target.value))}
              aria-label="Year"
              className="h-10 cursor-pointer rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100"
            >
              {getYearOptions().map((optionYear) => (
                <option key={optionYear} value={optionYear}>
                  {optionYear}
                </option>
              ))}
            </select>
            <p className="whitespace-nowrap text-sm tabular-nums text-slate-500" aria-live="polite">
              {resultLabel}
            </p>
          </div>
        </div>
      </section>

      {/* Table / error */}
      {error ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-16 text-center shadow-sm">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50">
            <AlertCircle className="h-6 w-6 text-rose-500" />
          </span>
          <p className="font-semibold text-slate-900">Couldn’t load self use orders</p>
          <p className="max-w-md text-sm text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => fetchOrders()}
            className="mt-1 cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Try again
          </button>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="max-h-[calc(100vh-17rem)] overflow-auto">
            <table className="min-w-287.5 w-full border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  {TABLE_HEADINGS.map((heading) => (
                    <th
                      key={heading}
                      className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3 text-xs font-semibold text-slate-500 backdrop-blur"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={`transition-opacity ${loading && !isInitialLoad ? 'opacity-50' : 'opacity-100'}`}>
                {isInitialLoad ? (
                  <SkeletonRows />
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={TABLE_HEADINGS.length} className="px-4 py-20">
                      <div className="flex flex-col items-center gap-2 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                          <FileSearch className="h-6 w-6 text-slate-400" />
                        </span>
                        <p className="font-semibold text-slate-900">
                          {search ? `No orders match “${search}”` : 'No self use orders found'}
                        </p>
                        <p className="text-sm text-slate-500">
                          {hasFilters ? 'Try a different search or clear the filters.' : `Nothing to review for ${year}.`}
                        </p>
                        {hasFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              clearSearch();
                              updateFilter(setApprovalStatus, '');
                            }}
                            className="mt-2 cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Clear search & filters
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => {
                    const companyName = order.company?.name;
                    const typeStyle = ORDER_TYPE_STYLES[order.orderType];
                    return (
                      <tr key={order._id} className="group transition-colors hover:bg-indigo-50/40">
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5 font-semibold tabular-nums text-slate-900">
                          <Highlight text={order.orderId} query={search} />
                        </td>
                        <td className="max-w-64 border-b border-slate-100 px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${getAvatarColor(companyName)}`}
                            >
                              {getInitials(companyName)}
                            </span>
                            <span className="truncate font-medium text-slate-800" title={companyName}>
                              <Highlight text={companyName} query={search} />
                            </span>
                          </div>
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          <Chip>{order.entity?.alias || order.entity?.name || '–'}</Chip>
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          {order.orderType ? <Chip className={typeStyle}>{order.orderType}</Chip> : '–'}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5 text-slate-600">
                          {order.product?.code || order.product?.name || '–'}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5 tabular-nums text-slate-800">
                          {order.capacity ?? '–'} <span className="text-slate-400">Mbps</span>
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5 tabular-nums text-slate-600">
                          {formatINR(order.offeredPrice?.rate)}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5 text-slate-600">
                          {formatDateDisplay(order.pcdDate)}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5 font-semibold tabular-nums text-slate-900">
                          {formatINR(order.summary?.totalGrand)}
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          <StatusBadge status={order.selfApprovalStatus} />
                        </td>
                        <td className="border-b border-slate-100 px-4 py-3.5">
                          {formatDateDisplay(order?.selfApprovalAt)} - {order?.selfApprovalBy?.name}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-100 px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <IconButton
                              label="View details"
                              onClick={() => openDetails(order)}
                              className="border-slate-200 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <Eye className="h-4 w-4" />
                            </IconButton>
                            <IconButton
                              label="View billing runs"
                              onClick={() => openRunHistory(order)}
                              className="border-slate-200 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <History className="h-4 w-4" />
                            </IconButton>
                            {/* Approve: available when pending OR rejected (re-approve after mistake) */}
                            {(order.selfApprovalStatus === 'PENDING' || order.selfApprovalStatus === 'REJECTED') && (
                              <IconButton
                                label={order.selfApprovalStatus === 'REJECTED' ? 'Re-approve order' : 'Approve order'}
                                onClick={() => setConfirmation({ order, action: 'APPROVE' })}
                                className="border-emerald-200 text-emerald-600 hover:bg-emerald-600 hover:text-white"
                              >
                                {order.selfApprovalStatus === 'REJECTED' ? (
                                  <RotateCcw className="h-4 w-4" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                              </IconButton>
                            )}

                            {/* Reject: only when pending */}
                            {order.selfApprovalStatus === 'PENDING' && (
                              <IconButton
                                label="Reject order"
                                onClick={() => setConfirmation({ order, action: 'REJECT' })}
                                className="border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white"
                              >
                                <X className="h-4 w-4" />
                              </IconButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!error && pagination.total > 0 && (
        <Pagination
          currentPage={page}
          totalItems={pagination.total}
          itemsPerPage={limit}
          onPageChange={setPage}
          onItemsPerPageChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
          className="mt-4"
        />
      )}

      {runHistory && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={closeRunHistory}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="billing-runs-title"
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 md:px-6">
              <div>
                <h2 id="billing-runs-title" className="text-lg font-semibold text-slate-900">
                  Billing runs
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Order {runHistory.order.orderId || runHistory.order._id}
                  {runHistory.approvalStatus && (
                    <>
                      {' · Approval Status: '}
                      <span
                        className={`font-semibold ${runHistory.approvalStatus === 'APPROVED'
                            ? 'text-emerald-600'
                            : runHistory.approvalStatus === 'REJECTED'
                              ? 'text-rose-600'
                              : 'text-slate-600'
                          }`}
                      >
                        {runHistory.approvalStatus.toLowerCase()}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={closeRunHistory}
                aria-label="Close billing runs"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="overflow-y-auto p-4 md:p-6">
              {runHistory.loading ? (
                <div className="flex items-center justify-center gap-3 py-20 text-sm font-medium text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                  Loading billing runs…
                </div>
              ) : runHistory.error ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center">
                  <AlertCircle className="h-8 w-8 text-rose-500" />
                  <p className="text-sm font-medium text-rose-700">{runHistory.error}</p>
                  <button
                    type="button"
                    onClick={() => openRunHistory(runHistory.order)}
                    className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Try again
                  </button>
                </div>
              ) : runHistory.runs.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="font-semibold text-slate-800">No billing runs found</p>
                  <p className="mt-1 text-sm text-slate-500">There are no recorded runs for this order.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {runHistory.runs.map((run) => (
                    <article key={run._id} className="overflow-hidden rounded-xl border border-slate-200">
                      <div className="border-b border-slate-100 bg-slate-50/70 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="font-semibold text-slate-900">
                              {formatBillingMonth(run.billingMonth, run.billingYear)}
                            </h3>
                            <p className="mt-1 text-xs text-slate-500">
                              {run.trigger || '–'} trigger · Started {formatDateTime(run.createdAt) || '–'}
                            </p>
                          </div>
                          <RunStatusBadge status={run.status} />
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                          {[
                            ['Bills', run.billCount],
                            ['Paid', run.paidCount],
                            ['Skipped', run.skippedCount],
                            ['Billed', formatINR(run.totalBillAmount)],
                            ['Paid amount', formatINR(run.totalPaidAmount)],
                            ['Skipped amount', formatINR(run.totalSkippedAmount)],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <p className="text-[11px] font-medium text-slate-500">{label}</p>
                              <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-slate-900" title={String(value ?? '–')}>
                                {value ?? '–'}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
                          <span>Initiated by <strong className="font-medium text-slate-700">{run.initiatedBy?.name || '–'}</strong></span>
                          <span>Approved by <strong className="font-medium text-slate-700">{run.approvedBy?.name || '–'}</strong></span>
                          {run.approvedAt && <span>Approved {formatDateTime(run.approvedAt)}</span>}
                        </div>
                      </div>

                      {Array.isArray(run.bills) && run.bills.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-190 text-left text-xs">
                            <thead className="bg-white text-slate-500">
                              <tr>
                                {['Internal Circuit', 'Status', 'Bill amount', 'Existing payment', 'Details'].map((heading) => (
                                  <th key={heading} className="px-4 py-2.5 font-semibold">{heading}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {run.bills.map((bill) => (
                                <tr key={bill._id} className="border-t border-slate-100 align-top">
                                  <td className="max-w-56 break-all px-4 py-3 font-medium text-slate-700">{bill.circuitKey || '–'}</td>
                                  <td className="px-4 py-3"><RunStatusBadge status={bill.status} /></td>
                                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">{formatINR(bill.billAmount)}</td>
                                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">{formatINR(bill.paymentReceived)}</td>
                                  {/* <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                                    {bill.paymentTransactionId?.transactionDate
                                      ? formatDateTime(bill.paymentTransactionId.transactionDate)
                                      : '–'}
                                  </td> */}
                                  <td className="max-w-64 px-4 py-3 text-slate-600">
                                    {bill.skipReason || bill.paymentTransactionId?.notes || '–'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="px-4 py-3 text-xs text-slate-500">No bill details for this run.</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Confirmation dialog */}
      {confirmation && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => !submitting && setConfirmation(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-confirm-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${confirmation.action === 'APPROVED' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                  }`}
              >
                {confirmation.action === 'APPROVED' ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
              </span>
              <div>
                <h2 id="approval-confirm-title" className="text-lg font-semibold text-slate-900">
                  Confirm {confirmMeta.noun}
                </h2>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {confirmation.order.selfApprovalStatus === 'REJECTED' && confirmation.action === 'APPROVE'
                    ? <>This order was previously rejected. Re-approve order <span className="font-semibold text-slate-900">{confirmation.order.orderId || confirmation.order._id}</span>?</>
                    : <>Are you sure you want to {confirmMeta.verb} order <span className="font-semibold text-slate-900">{confirmation.order.orderId || confirmation.order._id}</span>?</>
                  }
                </p>
              </div>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Company</dt>
                <dd className="font-medium text-slate-800">{confirmation.order.company?.name || '–'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Capacity</dt>
                <dd className="font-medium tabular-nums text-slate-800">{confirmation.order.capacity ?? '–'} Mbps</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Grand total</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {formatINR(confirmation.order.summary?.totalGrand)}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                disabled={submitting}
                className="cursor-pointer rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitDecision}
                disabled={submitting}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 ${confirmation.action === 'APPROVED' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirmMeta.verb.charAt(0).toUpperCase() + confirmMeta.verb.slice(1)} order
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

export default SelfUseOrdersComp;