import { RoomStorage } from "./storage.js";
import { isFirebaseConfigured } from "./firebase-config.js";
    /*************************************************************************
     * 1. 상수 및 유틸리티
     *************************************************************************/
    const MEMBER_COLORS = [
      '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0D9488', '#4F46E5',
      '#B45309', '#059669', '#E11D48', '#0284C7', '#9333EA', '#65A30D'
    ];
    const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

    function pad2(n) {
      return String(n).padStart(2, '0');
    }

    function formatDateKey(year, month, day) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }

    function parseDateKey(dateKey) {
      const [y, m, d] = dateKey.split('-').map(Number);
      return { year: y, month: m, day: d };
    }

    function getDaysInMonth(year, month) {
      return new Date(year, month, 0).getDate();
    }

    function getDayOfWeek(year, month, day) {
      return new Date(year, month - 1, day).getDay();
    }

    function formatKoreanDate(dateKey) {
      const { year, month, day } = parseDateKey(dateKey);
      const dow = DAY_NAMES[getDayOfWeek(year, month, day)];
      return `${month}월 ${day}일(${dow})`;
    }

    function generateRoomCode() {
      const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      return code;
    }

    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;')
    .replace(/'/g, '&' + '#39;');
    }

    function getShareUrl(roomId) {
      try {
        const base = window.location.origin && window.location.origin !== 'null'
          ? window.location.origin + window.location.pathname
          : 'https://moim-date.app/';
        return `${base}?room=${roomId}`;
      } catch (e) {
        return `https://moim-date.app/?room=${roomId}`;
      }
    }

    // iFrame 안전한 클립보드 복사
    function copyToClipboard(text, successMsg = '클립보드에 복사되었습니다.') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, 99999);
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (ok) {
          showToast(successMsg, 'success');
          return true;
        }
      } catch (e) {
        console.error('Copy failed:', e);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => showToast(successMsg, 'success'))
          .catch(() => showToast('복사에 실패했습니다. 직접 선택해 복사해 주세요.', 'error'));
      } else {
        showToast('복사에 실패했습니다.', 'error');
      }
      return false;
    }

    function showToast(message, type = 'info') {
      const root = document.getElementById('toast-root');
      const el = document.createElement('div');
      const colors = {
        success: 'bg-slate-900 text-white border border-slate-700',
        error: 'bg-red-600 text-white',
        info: 'bg-slate-800 text-white'
      };
      const icons = {
        success: `<svg class="w-4 h-4 text-emerald-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>`,
        error: `<svg class="w-4 h-4 text-red-200 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M12 3a9 9 0 100 18 9 9 0 000-18z"/></svg>`,
        info: `<svg class="w-4 h-4 text-blue-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
      };
      el.className = `pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium animate-slide-up ${colors[type] || colors.info}`;
      el.innerHTML = `${icons[type] || icons.info}<span>${escapeHtml(message)}</span>`;
      root.appendChild(el);
      setTimeout(() => {
        el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateY(8px)';
        setTimeout(() => el.remove(), 260);
      }, 2400);
    }

    /*************************************************************************
     * 3. 도메인 로직 (날짜 계산, 1단계 소거, 2단계 집계)
     *************************************************************************/
    function computeRoomMetrics(room) {
      const daysInMonth = getDaysInMonth(room.year, room.month);
      const defaultSet = new Set(room.defaultUnavailableDates || []);
      const members = room.members || [];

      const dateDetails = {};
      const remainingDates = [];
      const nonDefaultDates = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const key = formatDateKey(room.year, room.month, d);
        const isDefaultUnav = defaultSet.has(key);
        const unavailableMembers = [];

        if (!isDefaultUnav) {
          members.forEach(m => {
            const list = (room.memberUnavailableDates && room.memberUnavailableDates[m.id]) || [];
            if (list.includes(key)) {
              unavailableMembers.push(m);
            }
          });
          nonDefaultDates.push({ dateKey: key, count: unavailableMembers.length, unavailableMembers });
          if (unavailableMembers.length === 0) {
            remainingDates.push(key);
          }
        }

        dateDetails[key] = {
          dateKey: key,
          day: d,
          dow: getDayOfWeek(room.year, room.month, d),
          isDefaultUnav,
          unavailableMembers,
          isRemaining: !isDefaultUnav && unavailableMembers.length === 0
        };
      }

      // 남는 날짜가 0일일 때 최소 불가일 상위 3개 계산
      const minUnavailableTop3 = [...nonDefaultDates]
        .sort((a, b) => a.count - b.count || a.dateKey.localeCompare(b.dateKey))
        .slice(0, 3);

      // 2단계 후보 날짜 결정 (남는 날짜 우선, 없으면 방장이 지정한 fallbackCandidates)
      const candidateDates = remainingDates.length > 0
        ? remainingDates
        : (room.fallbackCandidates && room.fallbackCandidates.length > 0 ? room.fallbackCandidates : []);

      // 2단계 득표 집계
      const candidateVotes = candidateDates.map(dateKey => {
        const voters = [];
        members.forEach(m => {
          const prefs = (room.memberPreferredDates && room.memberPreferredDates[m.id]) || [];
          if (prefs.includes(dateKey)) {
            voters.push(m);
          }
        });
        return {
          dateKey,
          voters,
          count: voters.length,
          unavailableCount: dateDetails[dateKey] ? dateDetails[dateKey].unavailableMembers.length : 0
        };
      }).sort((a, b) => b.count - a.count || a.dateKey.localeCompare(b.dateKey));

      const maxVotes = candidateVotes.length > 0 ? candidateVotes[0].count : 0;
      const topDates = maxVotes > 0 ? candidateVotes.filter(c => c.count === maxVotes).map(c => c.dateKey) : [];

      const step1DoneCount = members.filter(m => room.memberStep1Done && room.memberStep1Done[m.id]).length;
      const step1NotDoneMembers = members.filter(m => !(room.memberStep1Done && room.memberStep1Done[m.id]));

      return {
        daysInMonth,
        dateDetails,
        remainingDates,
        minUnavailableTop3,
        candidateDates,
        candidateVotes,
        maxVotes,
        topDates,
        step1DoneCount,
        step1NotDoneMembers
      };
    }

    /*************************************************************************
     * 4. 전역 앱 상태
     *************************************************************************/
    const state = {
      view: 'home', // 'home' | 'room'
      roomId: null,
      room: null,
      activeTab: 'vote', // 'vote' | 'status'
      selectedMemberId: null,
      inspectedDateKey: null, // 1단계 달력에서 상세 확인 중인 날짜

      // 홈 화면 폼 상태
      createForm: {
        title: '',
        year: 2027,
        month: 1,
        excludedDays: [0, 6], // 0:일, 6:토
        joinMode: 'self', // 'self' | 'preset'
        allowSelfJoinWithPreset: true,
        presetMembers: [],
        presetInput: '',
        adminPin: ''
      },
      joinCodeInput: '',
      recentRooms: []
    };

    /*************************************************************************
     * 5. 라우팅 및 초기화
     *************************************************************************/
    let unsubscribeRoom = null;

    async function clearRoomSubscription() {
      if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
      }
    }

    async function refreshRecentRooms() {
      state.recentRooms = await RoomStorage.getRecentRooms();
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (state.view === 'home' && !isTyping) render();
    }

    async function initApp() {
      await RoomStorage.initSeed();

      // URL 파라미터 확인 (?room=코드)
      try {
        const params = new URLSearchParams(window.location.search);
        const roomParam = params.get('room');
        if (roomParam) {
          await openRoom(roomParam.trim(), false);
          return;
        }
      } catch (e) {}

      render();
      refreshRecentRooms();
    }

    function updateUrlRoomParam(roomId) {
      try {
        const url = new URL(window.location.href);
        if (roomId) {
          url.searchParams.set('room', roomId);
        } else {
          url.searchParams.delete('room');
        }
        window.history.replaceState({}, '', url.toString());
      } catch (e) {
        // sandboxed iframe에서는 무시
      }
    }

    async function goHome() {
      clearRoomSubscription();
      state.view = 'home';
      state.roomId = null;
      state.room = null;
      state.selectedMemberId = null;
      state.inspectedDateKey = null;
      updateUrlRoomParam(null);
      render();
      refreshRecentRooms();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function openRoom(roomId, pushUrl = true) {
      clearRoomSubscription();
      let room = null;
      try {
        room = await RoomStorage.getRoom(roomId);
      } catch (err) {
        showToast(err.message || '방 정보를 불러오지 못했습니다.', 'error');
        state.view = 'home';
        render();
        return;
      }
      if (!room) {
        showToast(`방 코드 '${roomId}'를 찾을 수 없습니다.`, 'error');
        state.view = 'home';
        render();
        return;
      }
      state.view = 'room';
      state.roomId = room.roomId;
      state.room = room;
      state.activeTab = 'vote';
      state.inspectedDateKey = null;
      RoomStorage.addRecentRoom(room.roomId);

      // 기기별 마지막 선택 멤버 복원
      const savedMemberId = RoomStorage.getMyMemberId(room.roomId);
      if (savedMemberId && room.members.some(m => m.id === savedMemberId)) {
        state.selectedMemberId = savedMemberId;
      } else if (room.members.length > 0) {
        state.selectedMemberId = room.members[0].id;
      } else {
        state.selectedMemberId = null;
      }

      if (pushUrl) updateUrlRoomParam(room.roomId);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });

      unsubscribeRoom = RoomStorage.subscribeRoom(room.roomId, (updatedRoom) => {
        if (!updatedRoom) {
          showToast('모임 방이 삭제되었습니다.', 'info');
          goHome();
          return;
        }
        state.room = updatedRoom;
        if (state.selectedMemberId && !updatedRoom.members.some(m => m.id === state.selectedMemberId)) {
          state.selectedMemberId = updatedRoom.members[0]?.id || null;
        }
        const activeTag = document.activeElement?.tagName;
        const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
        const isModalOpen = Boolean(document.getElementById('modal-root')?.innerHTML.trim());
        if (!isTyping && !isModalOpen) {
          render();
        }
      });
    }

    /*************************************************************************
     * 6. 모달 시스템 (alert/confirm/prompt 대체)
     *************************************************************************/
    function closeModal() {
      document.getElementById('modal-root').innerHTML = '';
    }

    function showModal({ title, contentHtml, maxWidth = 'max-w-md', isDrawer = false }) {
      const root = document.getElementById('modal-root');
      const backdropAlign = isDrawer ? 'items-end sm:items-center sm:p-4' : 'items-center p-4';
      const containerClass = isDrawer
        ? 'relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[88vh] flex flex-col animate-slide-up'
        : `relative w-full ${maxWidth} bg-white rounded-2xl shadow-2xl max-h-[88vh] flex flex-col animate-slide-up`;

      root.innerHTML = `
        <div class="fixed inset-0 z-50 flex ${backdropAlign} justify-center bg-slate-900/50 backdrop-blur-sm" onclick="if(event.target === this) closeModal()">
          <div class="${containerClass}" onclick="event.stopPropagation()">
            <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
              <h3 class="text-base font-bold text-slate-900">${title}</h3>
              <button onclick="closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition" aria-label="닫기">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div class="p-5 overflow-y-auto">${contentHtml}</div>
          </div>
        </div>
      `;
    }

    function showConfirmModal({ title, message, confirmText = '확인', confirmClass = 'bg-blue-600 hover:bg-blue-700 text-white', onConfirm }) {
      window.__modalConfirmCallback = () => {
        closeModal();
        onConfirm();
      };
      showModal({
        title,
        maxWidth: 'max-w-sm',
        contentHtml: `
          <p class="text-sm text-slate-600 leading-relaxed mb-5">${message}</p>
          <div class="flex gap-2.5">
            <button onclick="closeModal()" class="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition">취소</button>
            <button onclick="window.__modalConfirmCallback()" class="flex-1 py-2.5 px-4 rounded-xl text-sm font-semibold transition ${confirmClass}">${confirmText}</button>
          </div>
        `
      });
    }

    /*************************************************************************
     * 7. 화면 A: 홈 / 새 모임 만들기 렌더링 및 핸들러
     *************************************************************************/
    function renderHome() {
      const recentRooms = state.recentRooms || [];
      const f = state.createForm;

      const yearOptions = [2026, 2027, 2028].map(y =>
        `<option value="${y}" ${f.year === y ? 'selected' : ''}>${y}년</option>`
      ).join('');
      const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1).map(m =>
        `<option value="${m}" ${f.month === m ? 'selected' : ''}>${m}월</option>`
      ).join('');

      const dayChips = [1, 2, 3, 4, 5, 6, 0].map(dow => {
        const active = f.excludedDays.includes(dow);
        return `
          <button type="button" onclick="toggleCreateExcludedDay(${dow})"
            class="flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
              active
                ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }">
            ${active ? '✓ ' : ''}${DAY_NAMES[dow]}
          </button>
        `;
      }).join('');

      const presetSection = f.joinMode === 'preset' ? `
        <div class="mt-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 animate-fade-in">
          <div class="flex gap-2">
            <input id="preset-member-input" type="text" placeholder="이름 입력 후 추가 (예: 김철수)"
              value="${escapeHtml(f.presetInput)}"
              oninput="state.createForm.presetInput = this.value"
              onkeydown="if(event.key==='Enter'){ event.preventDefault(); addPresetMember(); }"
              class="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="button" onclick="addPresetMember()"
              class="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg transition shrink-0">
              + 추가
            </button>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${f.presetMembers.length === 0
              ? `<span class="text-xs text-slate-400">아직 추가된 참여자가 없습니다.</span>`
              : f.presetMembers.map((name, idx) => `
                  <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700">
                    <span class="w-2 h-2 rounded-full" style="background:${MEMBER_COLORS[idx % MEMBER_COLORS.length]}"></span>
                    ${escapeHtml(name)}
                    <button type="button" onclick="removePresetMember(${idx})" class="text-slate-400 hover:text-red-500 ml-0.5">×</button>
                  </span>
                `).join('')
            }
          </div>
          <label class="flex items-center gap-2 pt-1 cursor-pointer">
            <input type="checkbox" ${f.allowSelfJoinWithPreset ? 'checked' : ''}
              onchange="state.createForm.allowSelfJoinWithPreset = this.checked"
              class="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300" />
            <span class="text-xs text-slate-600">초대 링크로 들어온 사람의 자유 참여도 함께 허용</span>
          </label>
        </div>
      ` : '';

      const recentListHtml = recentRooms.length === 0
        ? `<div class="text-center py-8 text-sm text-slate-400">최근 참여한 모임이 없습니다.</div>`
        : recentRooms.map(r => {
            const m = computeRoomMetrics(r);
            const badge = r.confirmedDate
              ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">확정: ${formatKoreanDate(r.confirmedDate)}</span>`
              : r.phase === 'step2'
                ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700">2단계 선호투표</span>`
                : `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700">1단계 불가체크</span>`;
            const isDemo = r.roomId === 'demo1470';
            return `
              <div onclick="openRoom('${r.roomId}')"
                class="group flex items-center justify-between p-3.5 bg-white hover:bg-blue-50/50 border border-slate-200 hover:border-blue-200 rounded-xl cursor-pointer transition">
                <div class="min-w-0 pr-3">
                  <div class="flex items-center gap-1.5 mb-1">
                    <span class="font-bold text-sm text-slate-900 truncate">${escapeHtml(r.meetingTitle)}</span>
                    ${isDemo ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 shrink-0">샘플</span>` : ''}
                  </div>
                  <div class="flex items-center gap-2 text-xs text-slate-500">
                    <span>${r.year}.${pad2(r.month)}</span>
                    <span>·</span>
                    <span>${r.members.length}명</span>
                    <span>·</span>
                    <button type="button"
                      onclick="event.stopPropagation(); copyToClipboard('${r.roomId}', '방 코드(${r.roomId})가 복사되었습니다!')"
                      class="inline-flex items-center gap-0.5 font-mono text-[11px] text-slate-500 hover:text-blue-600 hover:bg-blue-50 px-1.5 py-0.5 -mx-1 rounded transition"
                      title="방 코드 복사">
                      <span>${r.roomId}</span>
                      <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                    </button>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  ${badge}
                  <svg class="w-4 h-4 text-slate-300 group-hover:text-blue-500 transition" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                </div>
              </div>
            `;
          }).join('');

      return `
        <!-- 상단 GNB -->
        <header class="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
          <div class="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              </div>
              <span class="font-bold text-base tracking-tight text-slate-900">모임날짜잡기</span>
            </div>
            <button onclick="document.getElementById('recent-rooms-section').scrollIntoView({behavior:'smooth'})"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition">
              내 모임
              <span class="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[11px]">${recentRooms.length}</span>
            </button>
          </div>
        </header>

        <main class="flex-1 max-w-xl w-full mx-auto px-4 py-6 space-y-6 pb-16">
          <!-- 방 코드로 바로 참여하기 -->
          <section class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <label class="block text-xs font-bold text-slate-500 mb-2">초대받은 방 코드가 있나요?</label>
            <div class="flex gap-2">
              <input type="text" placeholder="방 코드 입력 (예: demo1470)"
                value="${escapeHtml(state.joinCodeInput)}"
                oninput="state.joinCodeInput = this.value"
                onkeydown="if(event.key==='Enter') handleJoinByCode()"
                class="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
              <button onclick="handleJoinByCode()"
                class="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition shrink-0">
                입장
              </button>
            </div>
          </section>

          <!-- 새 모임 만들기 카드 폼 -->
          <section class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <div>
              <h1 class="text-lg font-bold text-slate-900">새 모임 만들기</h1>
              <p class="text-xs text-slate-500 mt-0.5">안 되는 날을 빼고, 남는 날 중 투표해 가장 빨리 날짜를 잡아요.</p>
            </div>

            <!-- 1. 모임 이름 -->
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1.5">1. 모임 이름</label>
              <input type="text" placeholder="예: 1470 교장 신년 모임"
                value="${escapeHtml(f.title)}"
                oninput="state.createForm.title = this.value"
                class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
            </div>

            <!-- 2. 대상 연·월 -->
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1.5">2. 대상 연·월</label>
              <div class="grid grid-cols-2 gap-2.5">
                <select onchange="state.createForm.year = Number(this.value)"
                  class="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                  ${yearOptions}
                </select>
                <select onchange="state.createForm.month = Number(this.value)"
                  class="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                  ${monthOptions}
                </select>
              </div>
            </div>

            <!-- 3. 기본 제외 요일 -->
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1.5">3. 기본 제외 요일 (기본 불가)</label>
              <div class="flex gap-1.5">${dayChips}</div>
            </div>

            <!-- 4. 참여자 등록 방식 -->
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-2">4. 참여자 등록 방식</label>
              <div class="space-y-2">
                <label class="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${f.joinMode === 'self' ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'}">
                  <input type="radio" name="joinMode" value="self" ${f.joinMode === 'self' ? 'checked' : ''}
                    onchange="state.createForm.joinMode='self'; render();"
                    class="mt-0.5 text-blue-600 focus:ring-blue-500" />
                  <div>
                    <div class="text-sm font-semibold text-slate-800">링크 받은 사람이 직접 이름 입력 (자유 참여)</div>
                    <div class="text-xs text-slate-500 mt-0.5">카톡방에 링크만 뿌리면 누구나 바로 이름을 등록해요.</div>
                  </div>
                </label>
                <label class="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${f.joinMode === 'preset' ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'}">
                  <input type="radio" name="joinMode" value="preset" ${f.joinMode === 'preset' ? 'checked' : ''}
                    onchange="state.createForm.joinMode='preset'; render();"
                    class="mt-0.5 text-blue-600 focus:ring-blue-500" />
                  <div>
                    <div class="text-sm font-semibold text-slate-800">방장이 명단 미리 입력</div>
                    <div class="text-xs text-slate-500 mt-0.5">정해진 멤버가 있을 때 미리 이름을 등록해 둡니다.</div>
                  </div>
                </label>
              </div>
              ${presetSection}
            </div>

            <!-- 5. 방장 관리용 PIN -->
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1.5">5. 방장 관리용 비밀번호 (숫자 4자리)</label>
              <input type="password" inputmode="numeric" maxlength="4" placeholder="예: 1234 (단계 전환·수정 시 필요)"
                value="${escapeHtml(f.adminPin)}"
                oninput="state.createForm.adminPin = this.value.replace(/[^0-9]/g, '').slice(0, 4); this.value = state.createForm.adminPin;"
                class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm tracking-widest focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
            </div>

            <!-- CTA 버튼 -->
            <button type="button" onclick="handleCreateRoom()"
              class="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-sm rounded-xl shadow-md shadow-blue-600/20 transition flex items-center justify-center gap-2">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
              모임 방 만들고 링크 복사
            </button>
          </section>

          <!-- 최근 참여한 모임 목록 -->
          <section id="recent-rooms-section" class="space-y-3">
            <div class="flex items-center justify-between px-1">
              <h2 class="text-sm font-bold text-slate-800">최근 참여한 모임 <span class="text-xs font-normal text-slate-400">(이 기기 기록)</span></h2>
            </div>
            <div class="space-y-2.5">
              ${recentListHtml}
            </div>
          </section>
        </main>
      `;
    }

    function toggleCreateExcludedDay(dow) {
      const arr = state.createForm.excludedDays;
      const idx = arr.indexOf(dow);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(dow);
      render();
    }

    function addPresetMember() {
      const name = state.createForm.presetInput.trim();
      if (!name) return;
      if (state.createForm.presetMembers.includes(name)) {
        showToast('이미 추가된 이름입니다.', 'error');
        return;
      }
      state.createForm.presetMembers.push(name);
      state.createForm.presetInput = '';
      render();
      const input = document.getElementById('preset-member-input');
      if (input) input.focus();
    }

    function removePresetMember(idx) {
      state.createForm.presetMembers.splice(idx, 1);
      render();
    }

    function handleJoinByCode() {
      let code = state.joinCodeInput.trim();
      if (!code) {
        showToast('방 코드를 입력해 주세요.', 'error');
        return;
      }

      // 전체 초대 링크(?room=코드)를 붙여넣은 경우 코드만 추출
      if (code.includes('room=')) {
        try {
          const url = new URL(code.startsWith('http') ? code : `https://${code}`);
          const roomParam = url.searchParams.get('room');
          if (roomParam) code = roomParam;
        } catch (e) {
          const m = code.match(/[?&]room=([^&#]+)/i);
          if (m && m[1]) code = decodeURIComponent(m[1]);
        }
      }

      // 공백 및 앞쪽 '#' 제거, 소문자 통일 (Firestore 문서 ID는 대소문자 구분)
      code = code.replace(/\s+/g, '').replace(/^#+/, '').toLowerCase();

      if (!code) {
        showToast('방 코드를 입력해 주세요.', 'error');
        return;
      }
      openRoom(code);
    }

    async function handleCreateRoom() {
      const f = state.createForm;
      const title = f.title.trim();
      if (!title) {
        showToast('모임 이름을 입력해 주세요.', 'error');
        return;
      }
      if (f.adminPin.length !== 4) {
        showToast('방장 관리용 4자리 숫자 비밀번호를 입력해 주세요.', 'error');
        return;
      }
      if (f.joinMode === 'preset' && f.presetMembers.length === 0 && !f.allowSelfJoinWithPreset) {
        showToast('최소 1명 이상의 참여자를 입력하거나 자유 참여를 허용해 주세요.', 'error');
        return;
      }

      const roomId = generateRoomCode();
      const daysInMonth = getDaysInMonth(f.year, f.month);
      const defaultUnavailableDates = [];
      for (let d = 1; d <= daysInMonth; d++) {
        if (f.excludedDays.includes(getDayOfWeek(f.year, f.month, d))) {
          defaultUnavailableDates.push(formatDateKey(f.year, f.month, d));
        }
      }

      const members = f.joinMode === 'preset'
        ? f.presetMembers.map((name, idx) => ({
            id: `m${idx + 1}`,
            name,
            color: MEMBER_COLORS[idx % MEMBER_COLORS.length]
          }))
        : [];

      const memberUnavailableDates = {};
      const memberStep1Done = {};
      const memberPreferredDates = {};
      members.forEach(m => {
        memberUnavailableDates[m.id] = [];
        memberStep1Done[m.id] = false;
        memberPreferredDates[m.id] = [];
      });

      const newRoom = {
        schemaVersion: 2,
        roomId,
        meetingTitle: title,
        year: f.year,
        month: f.month,
        phase: 'step1',
        adminPin: f.adminPin,
        allowSelfJoin: f.joinMode === 'self' ? true : f.allowSelfJoinWithPreset,
        confirmedDate: null,
        fallbackCandidates: [],
        members,
        defaultUnavailableDates,
        memberUnavailableDates,
        memberStep1Done,
        memberPreferredDates,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await RoomStorage.saveRoom(newRoom);
      RoomStorage.setAdminAuthed(roomId); // 방 생성자는 즉시 인증

      // 폼 초기화
      state.createForm.title = '';
      state.createForm.presetMembers = [];
      state.createForm.presetInput = '';
      state.createForm.adminPin = '';

      const shareUrl = getShareUrl(roomId);
      copyToClipboard(shareUrl, '모임 방이 생성되고 초대 링크가 복사되었습니다!');

      render();

      // 방 생성 완료 모달 표시
      showModal({
        title: '🎉 모임 방이 만들어졌어요!',
        contentHtml: `
          <div class="space-y-4">
            <div class="p-4 bg-blue-50 rounded-xl border border-blue-100 space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="text-slate-500 font-medium">방 코드</span>
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-bold text-blue-700 text-sm">${roomId}</span>
                  <button type="button" onclick="copyToClipboard('${roomId}', '방 코드(${roomId})가 복사되었습니다!')"
                    class="px-2 py-0.5 rounded-md bg-white hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-semibold transition">
                    코드 복사
                  </button>
                </div>
              </div>
              <div class="flex items-center justify-between text-xs">
                <span class="text-slate-500 font-medium">방장 PIN 번호</span>
                <span class="font-mono font-bold text-slate-900 text-sm">${newRoom.adminPin}</span>
              </div>
              <div class="pt-2 border-t border-blue-100">
                <div class="text-[11px] text-slate-500 mb-1">초대 공유 링크</div>
                <div class="p-2 bg-white rounded-lg border border-blue-100 text-xs font-mono text-slate-700 break-all">${escapeHtml(shareUrl)}</div>
              </div>
            </div>
            <p class="text-xs text-slate-500 leading-relaxed">
              방장 PIN 번호는 단계 전환이나 참여자 관리 시 필요하니 꼭 기억해 두세요.
            </p>
            <div class="flex gap-2.5 pt-1">
              <button onclick="copyToClipboard('${escapeHtml(shareUrl)}', '초대 링크가 복사되었습니다!')"
                class="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold transition">
                링크 복사
              </button>
              <button onclick="closeModal(); openRoom('${roomId}');"
                class="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition">
                모임 방으로 이동
              </button>
            </div>
          </div>
        `
      });
    }

    /*************************************************************************
     * 8. 화면 B & C: 모임 방 메인 (투표하기 / 현황·결과)
     *************************************************************************/
    function renderRoom() {
      const room = state.room;
      const metrics = computeRoomMetrics(room);
      const isStep2 = room.phase === 'step2';

      // 확정 배너
      const confirmedBanner = room.confirmedDate ? `
        <div class="bg-emerald-600 text-white px-4 py-3">
          <div class="max-w-2xl mx-auto flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-sm font-bold">
              <span>🎉</span>
              <span>모임 날짜 확정: ${room.year}년 ${formatKoreanDate(room.confirmedDate)}</span>
            </div>
            <span class="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-semibold shrink-0">확정됨</span>
          </div>
        </div>
      ` : '';

      return `
        <!-- 상단 고정 헤더 -->
        <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
          <div class="max-w-2xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <button onclick="goHome()" class="p-2 -ml-1 rounded-xl text-slate-600 hover:bg-slate-100 transition shrink-0" title="홈으로">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
              </button>
              <div class="min-w-0">
                <h1 class="font-bold text-sm sm:text-base text-slate-900 truncate">${escapeHtml(room.meetingTitle)}</h1>
                <div class="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                  <span>${room.year}.${pad2(room.month)} ·</span>
                  <button type="button"
                    onclick="copyToClipboard('${room.roomId}', '방 코드(${room.roomId})가 복사되었습니다!')"
                    class="inline-flex items-center gap-0.5 font-mono text-slate-600 hover:text-blue-600 hover:bg-blue-50 px-1 py-0.5 -ml-1 rounded transition"
                    title="방 코드 복사">
                    <span>${room.roomId}</span>
                    <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                  </button>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button onclick="copyToClipboard(getShareUrl('${room.roomId}'), '초대 링크가 복사되었습니다! 카톡에 붙여넣어 공유하세요.')"
                class="p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-blue-600 transition" title="링크 공유">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
              </button>
              <button onclick="openAdminDrawer()"
                class="p-2 rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition" title="방장 관리">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              </button>
            </div>
          </div>
          <!-- 2단 탭 전환 -->
          <div class="max-w-2xl mx-auto px-4 flex border-t border-slate-100">
            <button onclick="state.activeTab='vote'; render();"
              class="flex-1 py-2.5 text-sm font-bold border-b-2 transition ${state.activeTab === 'vote' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}">
              투표하기
            </button>
            <button onclick="state.activeTab='status'; render();"
              class="flex-1 py-2.5 text-sm font-bold border-b-2 transition ${state.activeTab === 'status' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}">
              현황·결과
            </button>
          </div>
        </header>

        ${confirmedBanner}

        <main class="flex-1 max-w-2xl w-full mx-auto px-3 sm:px-4 py-4 pb-28">
          ${state.activeTab === 'vote' ? renderVoteTab(room, metrics) : renderStatusTab(room, metrics)}
        </main>
      `;
    }

    function renderVoteTab(room, metrics) {
      const isStep2 = room.phase === 'step2';
      const currentMember = room.members.find(m => m.id === state.selectedMemberId) || null;

      // 단계 표시기 (Stepper) + 1줄 요약
      const stepperHtml = `
        <div class="bg-white rounded-2xl border border-slate-200 p-3.5 mb-4 shadow-sm">
          <div class="flex items-center justify-between text-xs font-bold mb-2">
            <div class="flex items-center gap-1.5 ${!isStep2 ? 'text-blue-600' : 'text-emerald-600'}">
              <span class="w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${!isStep2 ? 'bg-blue-600 text-white' : 'bg-emerald-100 text-emerald-700'}">1</span>
              <span>불가일 체크</span>
            </div>
            <div class="flex-1 h-0.5 mx-2.5 ${isStep2 ? 'bg-blue-500' : 'bg-slate-200'} rounded-full"></div>
            <div class="flex items-center gap-1.5 ${isStep2 ? 'text-blue-600' : 'text-slate-400'}">
              <span class="w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${isStep2 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-400'}">2</span>
              <span>선호일 투표</span>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
            <span>완료 <strong class="text-slate-800">${metrics.step1DoneCount}/${room.members.length}명</strong></span>
            <span class="text-slate-300">|</span>
            <span>남는 날 <strong class="${metrics.remainingDates.length > 0 ? 'text-emerald-600' : 'text-red-500'}">${metrics.remainingDates.length}일</strong></span>
            ${isStep2 ? `
              <span class="text-slate-300">|</span>
              <span>1위 <strong class="text-blue-600">${metrics.maxVotes}표</strong></span>
            ` : ''}
          </div>
        </div>
      `;

      // 참여자 선택 가로 스크롤 칩 바
      const memberChipsHtml = `
        <div class="mb-4">
          <div class="flex items-center justify-between mb-1.5 px-1">
            <span class="text-xs font-bold text-slate-600">내 이름 선택</span>
            ${currentMember ? `<span class="text-[11px] text-slate-400">현재 선택: <strong style="color:${currentMember.color}">${escapeHtml(currentMember.name)}</strong></span>` : ''}
          </div>
          <div class="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
            ${room.members.map(m => {
              const selected = m.id === state.selectedMemberId;
              const done = !!(room.memberStep1Done && room.memberStep1Done[m.id]);
              return `
                <button onclick="handleSelectMember('${m.id}')"
                  class="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold border transition shrink-0 ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${m.color}"></span>
                  <span>${escapeHtml(m.name)}</span>
                  ${done ? `<svg class="w-3.5 h-3.5 ${selected ? 'text-emerald-400' : 'text-emerald-500'}" fill="none" stroke="currentColor" stroke-width="2.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>` : ''}
                </button>
              `;
            }).join('')}
            ${room.allowSelfJoin ? `
              <button onclick="openSelfJoinModal()"
                class="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold border border-dashed border-blue-400 text-blue-600 bg-blue-50/60 hover:bg-blue-100/70 transition shrink-0">
                + 내 이름 추가
              </button>
            ` : ''}
          </div>
        </div>
      `;

      // 참여자가 한 명도 없을 때 안내
      if (!currentMember) {
        return `
          ${stepperHtml}
          ${memberChipsHtml}
          <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <div class="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"/></svg>
            </div>
            <p class="text-sm font-bold text-slate-800">아직 등록된 참여자가 없습니다</p>
            <p class="text-xs text-slate-500">위의 [+ 내 이름 추가] 버튼을 눌러 투표에 참여해 보세요!</p>
          </div>
        `;
      }

      // 남는 날짜 0일 경고 배너 (1단계일 때)
      const zeroRemainingAlert = (!isStep2 && metrics.remainingDates.length === 0 && metrics.minUnavailableTop3.length > 0) ? `
        <div class="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
          <div class="flex items-center gap-1.5 text-xs font-bold text-amber-800">
            <span>⚠️</span>
            <span>전원 가능한 날짜가 0일입니다!</span>
          </div>
          <p class="text-xs text-amber-700 leading-relaxed">
            불가 인원이 가장 적은 날짜 Top 3입니다. 방장 관리(⚙️)에서 이 날짜들로 2단계 투표를 열 수 있어요.
          </p>
          <div class="flex flex-wrap gap-1.5">
            ${metrics.minUnavailableTop3.map(item => `
              <span class="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-xs font-semibold text-amber-900">
                ${formatKoreanDate(item.dateKey)} <span class="text-amber-600">(불가 ${item.count}명)</span>
              </span>
            `).join('')}
          </div>
        </div>
      ` : '';

      // 2단계 상단 후보 날짜 카드 리스트
      const step2CandidateCards = isStep2 ? `
        <div class="mb-4 space-y-2.5">
          <div class="flex items-center justify-between px-1">
            <h2 class="text-xs font-bold text-slate-700">후보 날짜 투표 (중복 선택 가능)</h2>
            <span class="text-[11px] text-slate-400">카드를 눌러 투표/취소</span>
          </div>
          ${metrics.candidateVotes.length === 0
            ? `<div class="p-4 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">후보 날짜가 없습니다. 방장 관리에서 설정해 주세요.</div>`
            : metrics.candidateVotes.map(item => {
                const myPrefs = (room.memberPreferredDates && room.memberPreferredDates[currentMember.id]) || [];
                const isVoted = myPrefs.includes(item.dateKey);
                const isTop = metrics.maxVotes > 0 && item.count === metrics.maxVotes;
                const pct = room.members.length > 0 ? Math.round((item.count / room.members.length) * 100) : 0;
                return `
                  <div onclick="togglePreferredDate('${item.dateKey}')"
                    class="p-3.5 rounded-2xl border-2 cursor-pointer transition active:scale-[0.99] ${
                      isVoted
                        ? 'bg-blue-50/70 border-blue-500 shadow-sm'
                        : isTop
                          ? 'bg-white border-blue-200 hover:border-blue-300'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                    }">
                    <div class="flex items-center justify-between mb-2">
                      <div class="flex items-center gap-2">
                        <span class="text-sm font-bold text-slate-900">${formatKoreanDate(item.dateKey)}</span>
                        ${isTop ? `<span class="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">👑 1위</span>` : ''}
                        ${item.unavailableCount > 0 ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">불가 ${item.unavailableCount}명</span>` : ''}
                      </div>
                      <div class="flex items-center gap-2">
                        <span class="text-sm font-bold ${isTop ? 'text-blue-600' : 'text-slate-700'}">${item.count}표</span>
                        <span class="w-5 h-5 rounded-full flex items-center justify-center border ${isVoted ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'}">
                          ${isVoted ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>` : ''}
                        </span>
                      </div>
                    </div>
                    <!-- 프로그레스 바 -->
                    <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div class="h-full rounded-full transition-all duration-300 ${isTop ? 'bg-blue-600' : 'bg-slate-400'}" style="width:${pct}%"></div>
                    </div>
                    <!-- 투표자 컬러 칩 -->
                    <div class="flex flex-wrap gap-1">
                      ${item.voters.length === 0
                        ? `<span class="text-[11px] text-slate-400">아직 투표한 사람이 없어요</span>`
                        : item.voters.map(v => `
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-medium text-slate-700">
                              <span class="w-1.5 h-1.5 rounded-full" style="background:${v.color}"></span>
                              ${escapeHtml(v.name)}
                            </span>
                          `).join('')
                      }
                    </div>
                  </div>
                `;
              }).join('')
          }
        </div>
      ` : '';

      // 월간 달력 렌더링
      const calendarHtml = renderCalendar(room, metrics, currentMember);

      // 1단계 날짜 상세 확인 바
      let detailBarHtml = '';
      if (!isStep2 && state.inspectedDateKey && metrics.dateDetails[state.inspectedDateKey]) {
        const info = metrics.dateDetails[state.inspectedDateKey];
        detailBarHtml = `
          <div class="mt-3 p-3.5 bg-white rounded-2xl border border-slate-200 shadow-sm animate-fade-in">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-xs font-bold text-slate-800">📅 ${formatKoreanDate(info.dateKey)} 불가 현황</span>
              <span class="text-[11px] font-semibold ${info.unavailableMembers.length === 0 ? 'text-emerald-600' : 'text-orange-600'}">
                ${info.isDefaultUnav ? '기본 불가일' : info.unavailableMembers.length === 0 ? '모두 가능 (남는 날)' : `불가 ${info.unavailableMembers.length}명`}
              </span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${info.isDefaultUnav
                ? `<span class="text-xs text-slate-400">주말 또는 방장이 설정한 기본 제외 날짜입니다.</span>`
                : info.unavailableMembers.length === 0
                  ? `<span class="text-xs text-emerald-600 font-medium">현재 불가 표시한 참여자가 없습니다.</span>`
                  : info.unavailableMembers.map(m => `
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700">
                        <span class="w-2 h-2 rounded-full" style="background:${m.color}"></span>
                        ${escapeHtml(m.name)}
                      </span>
                    `).join('')
              }
            </div>
          </div>
        `;
      }

      // 하단 고정 액션바 (Sticky)
      const myUnavCount = ((room.memberUnavailableDates && room.memberUnavailableDates[currentMember.id]) || []).length;
      const myStep1Done = !!(room.memberStep1Done && room.memberStep1Done[currentMember.id]);
      const myPrefCount = ((room.memberPreferredDates && room.memberPreferredDates[currentMember.id]) || []).length;

      const stickyBar = !isStep2 ? `
        <div class="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3">
          <div class="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <div>
              <div class="text-[11px] text-slate-500">${escapeHtml(currentMember.name)}님 선택 불가일</div>
              <div class="text-sm font-bold text-slate-900">${myUnavCount}일</div>
            </div>
            <button onclick="toggleStep1Done()"
              class="px-5 py-2.5 rounded-xl text-sm font-bold transition active:scale-[0.98] ${
                myStep1Done
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20'
              }">
              ${myStep1Done ? '✓ 1단계 제출 완료 (취소)' : '1단계 제출 완료'}
            </button>
          </div>
        </div>
      ` : `
        <div class="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3">
          <div class="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <div>
              <div class="text-[11px] text-slate-500">${escapeHtml(currentMember.name)}님 선호 선택</div>
              <div class="text-sm font-bold text-blue-600">${myPrefCount}개 선택됨</div>
            </div>
            <button onclick="state.activeTab='status'; render(); window.scrollTo({top:0,behavior:'smooth'});"
              class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition">
              현황·결과 보기 →
            </button>
          </div>
        </div>
      `;

      return `
        ${stepperHtml}
        ${memberChipsHtml}
        ${zeroRemainingAlert}
        ${step2CandidateCards}
        ${calendarHtml}
        ${detailBarHtml}
        ${stickyBar}
      `;
    }

    function renderCalendar(room, metrics, currentMember) {
      const isStep2 = room.phase === 'step2';
      const firstDow = getDayOfWeek(room.year, room.month, 1);
      const myUnavSet = new Set((room.memberUnavailableDates && room.memberUnavailableDates[currentMember.id]) || []);
      const myPrefSet = new Set((room.memberPreferredDates && room.memberPreferredDates[currentMember.id]) || []);
      const candidateSet = new Set(metrics.candidateDates);
      const voteCountMap = {};
      metrics.candidateVotes.forEach(c => { voteCountMap[c.dateKey] = c.count; });

      let cellsHtml = '';
      // 앞쪽 빈 칸
      for (let i = 0; i < firstDow; i++) {
        cellsHtml += `<div class="min-h-[68px] sm:min-h-[82px] bg-slate-50/50 rounded-xl"></div>`;
      }

      for (let d = 1; d <= metrics.daysInMonth; d++) {
        const key = formatDateKey(room.year, room.month, d);
        const info = metrics.dateDetails[key];

        if (!isStep2) {
          // 1단계: 불가일 체크 달력
          const isMine = myUnavSet.has(key);
          const hasOthers = info.unavailableMembers.some(m => m.id !== currentMember.id);
          const isInspected = state.inspectedDateKey === key;

          let cellClass = '';
          let subContent = '';

          if (info.isDefaultUnav) {
            cellClass = 'bg-[#F3F4F6] text-[#9CA3AF] border border-transparent cursor-not-allowed';
            subContent = `<span class="text-[10px] font-medium mt-1">기본불가</span>`;
          } else if (isMine) {
            cellClass = 'bg-[#FEE2E2] text-red-900 border-2 border-[#EF4444] cursor-pointer';
            subContent = `
              <span class="text-[10px] font-bold text-red-600 mt-0.5">내 불가</span>
              ${renderDotsOrNames(info.unavailableMembers)}
            `;
          } else if (hasOthers) {
            cellClass = 'bg-[#FFF7ED] text-slate-800 border border-[#FDBA74] cursor-pointer hover:bg-orange-100/60';
            subContent = renderDotsOrNames(info.unavailableMembers);
          } else {
            cellClass = 'bg-white text-slate-900 border-2 border-[#10B981] cursor-pointer hover:bg-emerald-50/50';
            subContent = `<span class="text-[10px] font-bold text-emerald-600 mt-1">남음</span>`;
          }

          cellsHtml += `
            <div onclick="${info.isDefaultUnav ? `inspectDate('${key}')` : `toggleUnavailableDate('${key}')`}"
              class="min-h-[68px] sm:min-h-[84px] p-1.5 rounded-xl flex flex-col justify-between transition select-none ${cellClass} ${isInspected ? 'ring-2 ring-blue-500 ring-offset-1' : ''}">
              <div class="flex items-center justify-between">
                <span class="text-xs sm:text-sm font-bold ${isMine ? 'line-through text-red-700' : ''}">${d}</span>
                ${!info.isDefaultUnav && info.unavailableMembers.length > 0 ? `<span class="text-[10px] font-bold text-slate-500 sm:hidden">${info.unavailableMembers.length}</span>` : ''}
              </div>
              <div class="flex flex-col items-start overflow-hidden">${subContent}</div>
            </div>
          `;
        } else {
          // 2단계: 선호일 투표 달력
          const isCandidate = candidateSet.has(key);
          const isVoted = myPrefSet.has(key);
          const votes = voteCountMap[key] || 0;
          const isTop = isCandidate && metrics.maxVotes > 0 && votes === metrics.maxVotes;

          let cellClass = '';
          let subContent = '';

          if (!isCandidate) {
            cellClass = 'bg-slate-100/80 text-slate-400 border border-transparent opacity-55 cursor-not-allowed';
            subContent = `<span class="text-[10px]">${info.isDefaultUnav ? '기본불가' : '제외'}</span>`;
          } else if (isTop) {
            cellClass = `bg-[#EFF6FF] text-blue-950 border-2 border-[#2563EB] cursor-pointer ${isVoted ? 'ring-2 ring-blue-300' : ''}`;
            subContent = `
              <span class="text-[10px] font-bold text-blue-600">👑 ${votes}표</span>
              ${isVoted ? `<span class="text-[9px] font-bold bg-blue-600 text-white px-1 rounded">내 선택</span>` : ''}
            `;
          } else {
            cellClass = `bg-white text-slate-900 border-2 ${isVoted ? 'border-blue-500 bg-blue-50/40' : 'border-emerald-400'} cursor-pointer hover:bg-blue-50/30`;
            subContent = `
              <span class="text-[10px] font-bold text-slate-600">${votes}표</span>
              ${isVoted ? `<span class="text-[9px] font-bold bg-blue-600 text-white px-1 rounded">내 선택</span>` : ''}
            `;
          }

          cellsHtml += `
            <div onclick="${isCandidate ? `togglePreferredDate('${key}')` : ''}"
              class="min-h-[68px] sm:min-h-[82px] p-1.5 rounded-xl flex flex-col justify-between transition select-none ${cellClass}">
              <span class="text-xs sm:text-sm font-bold">${d}</span>
              <div class="flex flex-col items-start gap-0.5">${subContent}</div>
            </div>
          `;
        }
      }

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-sm">
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-sm font-bold text-slate-900">${room.year}년 ${room.month}월</h3>
            <span class="text-[11px] font-medium text-slate-500">
              ${!isStep2 ? '안 되는 날짜를 눌러 빼주세요' : '파란/초록 후보 날짜를 눌러 투표하세요'}
            </span>
          </div>

          <!-- 요일 헤더 -->
          <div class="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5 text-center">
            ${DAY_NAMES.map((dn, idx) => `
              <div class="text-[11px] font-bold py-1 ${idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-500' : 'text-slate-500'}">${dn}</div>
            `).join('')}
          </div>

          <!-- 날짜 그리드 -->
          <div class="grid grid-cols-7 gap-1 sm:gap-1.5">
            ${cellsHtml}
          </div>

          <!-- 범례 -->
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
            ${!isStep2 ? `
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-[#FEE2E2] border border-[#EF4444]"></span>내 불가</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-[#FFF7ED] border border-[#FDBA74]"></span>타인 불가</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-white border-2 border-[#10B981]"></span>남는 날</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-[#F3F4F6]"></span>기본불가</span>
            ` : `
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-[#EFF6FF] border border-[#2563EB]"></span>1위 후보</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-white border-2 border-emerald-400"></span>후보 날짜</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-slate-100"></span>제외됨</span>
            `}
          </div>
        </div>
      `;
    }

    function renderDotsOrNames(members) {
      if (!members || members.length === 0) return '';
      // 모바일: 색상 점 / 데스크톱(sm 이상): 이름 태그
      const dots = members.slice(0, 5).map(m =>
        `<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${m.color}"></span>`
      ).join('');
      const names = members.slice(0, 2).map(m =>
        `<span class="text-[10px] leading-tight truncate max-w-full font-medium" style="color:${m.color}">${escapeHtml(m.name)}</span>`
      ).join('');
      const more = members.length > 2 ? `<span class="text-[9px] text-slate-400">+${members.length - 2}</span>` : '';

      return `
        <div class="flex flex-wrap gap-0.5 mt-1 sm:hidden">${dots}</div>
        <div class="hidden sm:flex flex-col w-full mt-0.5">${names}${more}</div>
      `;
    }

    /*************************************************************************
     * 9. 화면 C: [현황·결과] 탭 (대시보드)
     *************************************************************************/
    function renderStatusTab(room, metrics) {
      const isStep2 = room.phase === 'step2';
      const topDateLabel = metrics.topDates.length > 0
        ? `${formatKoreanDate(metrics.topDates[0])}${metrics.topDates.length > 1 ? ` 외 ${metrics.topDates.length - 1}` : ''}`
        : '-';

      return `
        <div class="space-y-4">
          <!-- 상단 2x2 요약 카드 -->
          <div class="grid grid-cols-2 gap-2.5">
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div class="text-[11px] font-semibold text-slate-500">현재 진행 단계</div>
              <div class="text-sm sm:text-base font-bold mt-1 ${isStep2 ? 'text-blue-600' : 'text-amber-600'}">
                ${room.confirmedDate ? '날짜 확정 완료' : isStep2 ? '2단계 선호 투표' : '1단계 불가 체크'}
              </div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div class="text-[11px] font-semibold text-slate-500">1단계 완료 인원</div>
              <div class="text-sm sm:text-base font-bold text-slate-900 mt-1">
                ${metrics.step1DoneCount} / ${room.members.length}명
              </div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div class="text-[11px] font-semibold text-slate-500">남는(후보) 날짜</div>
              <div class="text-sm sm:text-base font-bold text-emerald-600 mt-1">
                ${metrics.candidateDates.length}일
              </div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div class="text-[11px] font-semibold text-slate-500">2단계 최다 득표</div>
              <div class="text-sm sm:text-base font-bold text-blue-600 mt-1 truncate">
                ${metrics.maxVotes > 0 ? `${metrics.maxVotes}표 (${topDateLabel})` : '투표 대기중'}
              </div>
            </div>
          </div>

          <!-- 후보 날짜 순위 카드 -->
          <section class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            <h2 class="text-sm font-bold text-slate-900">후보 날짜 득표 순위</h2>
            ${metrics.candidateVotes.length === 0
              ? `<p class="text-xs text-slate-400 py-3 text-center">현재 남는 후보 날짜가 없습니다.</p>`
              : `<div class="space-y-3">
                  ${metrics.candidateVotes.map((c, idx) => {
                    const pct = room.members.length > 0 ? Math.round((c.count / room.members.length) * 100) : 0;
                    const isTop = metrics.maxVotes > 0 && c.count === metrics.maxVotes;
                    return `
                      <div class="space-y-1.5">
                        <div class="flex items-center justify-between text-xs">
                          <div class="flex items-center gap-1.5 font-bold text-slate-800">
                            <span>${isTop ? '👑' : `${idx + 1}.`}</span>
                            <span>${formatKoreanDate(c.dateKey)}</span>
                          </div>
                          <span class="font-bold ${isTop ? 'text-blue-600' : 'text-slate-600'}">${c.count}표 (${pct}%)</span>
                        </div>
                        <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div class="h-full rounded-full ${isTop ? 'bg-blue-600' : 'bg-slate-400'}" style="width:${pct}%"></div>
                        </div>
                        <div class="flex flex-wrap gap-1">
                          ${c.voters.map(v => `
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                              <span class="w-1.5 h-1.5 rounded-full" style="background:${v.color}"></span>
                              ${escapeHtml(v.name)}
                            </span>
                          `).join('')}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>`
            }
          </section>

          <!-- 회원별 참여 현황표 -->
          <section class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">참여자별 현황 (${room.members.length}명)</h2>
              ${metrics.step1NotDoneMembers.length > 0 ? `
                <button onclick="copyNudgeMessage()"
                  class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[11px] font-bold transition">
                  📢 미제출자 독촉 복사
                </button>
              ` : ''}
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="border-b border-slate-100 text-slate-400">
                    <th class="py-2 font-semibold">이름</th>
                    <th class="py-2 font-semibold text-center">1단계</th>
                    <th class="py-2 font-semibold text-center">불가일</th>
                    <th class="py-2 font-semibold text-center">2단계</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${room.members.map(m => {
                    const done = !!(room.memberStep1Done && room.memberStep1Done[m.id]);
                    const unavLen = ((room.memberUnavailableDates && room.memberUnavailableDates[m.id]) || []).length;
                    const prefLen = ((room.memberPreferredDates && room.memberPreferredDates[m.id]) || []).length;
                    return `
                      <tr>
                        <td class="py-2.5 font-semibold text-slate-800">
                          <div class="flex items-center gap-1.5">
                            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${m.color}"></span>
                            <span>${escapeHtml(m.name)}</span>
                          </div>
                        </td>
                        <td class="py-2.5 text-center">
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
                            ${done ? '완료' : '미제출'}
                          </span>
                        </td>
                        <td class="py-2.5 text-center font-medium text-slate-600">${unavLen}일</td>
                        <td class="py-2.5 text-center font-bold ${prefLen > 0 ? 'text-blue-600' : 'text-slate-400'}">${prefLen}개</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </section>

          <!-- 하단 CTA: 카톡 공지용 결과 복사 -->
          <button onclick="copyResultSummary()"
            class="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-2xl shadow-md transition flex items-center justify-center gap-2">
            <span>📋</span>
            <span>카톡 공지용 결과 복사</span>
          </button>
        </div>
      `;
    }

    /*************************************************************************
     * 10. 투표 상호작용 핸들러
     *************************************************************************/
    function handleSelectMember(memberId) {
      if (state.selectedMemberId === memberId) return;
      const target = state.room.members.find(m => m.id === memberId);
      if (!target) return;

      const savedMyId = RoomStorage.getMyMemberId(state.room.roomId);
      // 이미 이 기기에서 선택한 본인이 있고, 다른 사람 칩을 누른 경우 실수 방지 확인
      if (savedMyId && savedMyId !== memberId) {
        showConfirmModal({
          title: '참여자 전환',
          message: `<strong>${escapeHtml(target.name)}</strong>님으로 전환하여 투표할까요?`,
          confirmText: '전환하기',
          onConfirm: async () => {
            state.selectedMemberId = memberId;
            RoomStorage.setMyMemberId(state.room.roomId, memberId);
            render();
          }
        });
      } else {
        state.selectedMemberId = memberId;
        RoomStorage.setMyMemberId(state.room.roomId, memberId);
        render();
      }
    }

    function openSelfJoinModal() {
      showModal({
        title: '새 참여자 등록',
        maxWidth: 'max-w-sm',
        contentHtml: `
          <div class="space-y-4">
            <p class="text-xs text-slate-500">모임에서 사용할 이름을 입력해 주세요. 색상은 자동으로 배정됩니다.</p>
            <input id="self-join-name" type="text" placeholder="이름 입력 (예: 홍길동)" maxlength="12"
              onkeydown="if(event.key==='Enter') submitSelfJoin()"
              class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <div class="flex gap-2">
              <button onclick="closeModal()" class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold">취소</button>
              <button onclick="submitSelfJoin()" class="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">참여하기</button>
            </div>
          </div>
        `
      });
      setTimeout(() => {
        const el = document.getElementById('self-join-name');
        if (el) el.focus();
      }, 60);
    }

    async function submitSelfJoin() {
      const input = document.getElementById('self-join-name');
      const name = input ? input.value.trim() : '';
      if (!name) {
        showToast('이름을 입력해 주세요.', 'error');
        return;
      }
      if (state.room.members.some(m => m.name === name)) {
        showToast('이미 등록된 이름입니다. 기존 칩을 선택해 주세요.', 'error');
        return;
      }
      const newId = 'm' + Date.now().toString(36);
      const color = MEMBER_COLORS[state.room.members.length % MEMBER_COLORS.length];
      state.room.members.push({ id: newId, name, color });
      state.room.memberUnavailableDates[newId] = [];
      state.room.memberStep1Done[newId] = false;
      state.room.memberPreferredDates[newId] = [];

      await RoomStorage.saveRoom(state.room);
      state.selectedMemberId = newId;
      RoomStorage.setMyMemberId(state.room.roomId, newId);
      closeModal();
      showToast(`${name}님으로 합류했습니다!`, 'success');
      render();
    }

    function inspectDate(dateKey) {
      state.inspectedDateKey = dateKey;
      render();
    }

    async function toggleUnavailableDate(dateKey) {
      const mId = state.selectedMemberId;
      if (!mId) return;
      state.inspectedDateKey = dateKey;

      if (!state.room.memberUnavailableDates[mId]) {
        state.room.memberUnavailableDates[mId] = [];
      }
      const list = state.room.memberUnavailableDates[mId];
      const idx = list.indexOf(dateKey);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(dateKey);

      await RoomStorage.saveRoom(state.room);
      render();
    }

    async function toggleStep1Done() {
      const mId = state.selectedMemberId;
      if (!mId) return;
      const current = !!(state.room.memberStep1Done && state.room.memberStep1Done[mId]);
      state.room.memberStep1Done[mId] = !current;
      await RoomStorage.saveRoom(state.room);

      if (!current) {
        showToast('1단계 불가일 제출이 완료되었습니다!', 'success');
      } else {
        showToast('1단계 제출을 취소했습니다.', 'info');
      }
      render();
    }

    async function togglePreferredDate(dateKey) {
      const mId = state.selectedMemberId;
      if (!mId) return;
      if (!state.room.memberPreferredDates[mId]) {
        state.room.memberPreferredDates[mId] = [];
      }
      const list = state.room.memberPreferredDates[mId];
      const idx = list.indexOf(dateKey);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(dateKey);

      await RoomStorage.saveRoom(state.room);
      render();
    }

    function copyNudgeMessage() {
      const metrics = computeRoomMetrics(state.room);
      const names = metrics.step1NotDoneMembers.map(m => m.name).join(', ');
      const msg = `[${state.room.meetingTitle}] 아직 1단계 불가일 투표 전이신 분들(${names}) 체크 부탁드려요!\n👉 ${getShareUrl(state.room.roomId)}`;
      copyToClipboard(msg, '미제출자 독촉 문구가 복사되었습니다!');
    }

    function copyResultSummary() {
      const r = state.room;
      const m = computeRoomMetrics(r);
      const topInfo = m.maxVotes > 0
        ? m.candidateVotes.filter(c => c.count === m.maxVotes)
            .map(c => `${formatKoreanDate(c.dateKey)} (${c.count}표: ${c.voters.map(v => v.name).join(', ')})`)
            .join(' / ')
        : '아직 득표 없음';

      const lines = [
        `[${r.meetingTitle} · ${r.year}년 ${r.month}월 일정 투표 현황]`,
        r.confirmedDate ? `🎉 확정 날짜: ${formatKoreanDate(r.confirmedDate)}` : `• 현재 단계: ${r.phase === 'step2' ? '2단계 선호일 투표' : '1단계 불가일 체크'}`,
        `• 1단계 완료: ${m.step1DoneCount}/${r.members.length}명 (후보 날짜 ${m.candidateDates.length}일)`,
        `• 현재 1위: ${topInfo}`,
        `• 투표 참여하기: ${getShareUrl(r.roomId)}`
      ];
      copyToClipboard(lines.join('\n'), '카톡 공지용 결과가 복사되었습니다!');
    }

    /*************************************************************************
     * 11. 화면 D: 방장 관리 모달/드로어 (⚙️ 버튼)
     *************************************************************************/
    function openAdminDrawer() {
      const room = state.room;
      if (!RoomStorage.isAdminAuthed(room.roomId)) {
        const isDemo = room.roomId === 'demo1470';
        showModal({
          title: '🔒 방장 인증',
          maxWidth: 'max-w-sm',
          contentHtml: `
            <div class="space-y-4">
              <p class="text-xs text-slate-500">
                방 생성 시 설정한 4자리 PIN 번호를 입력해 주세요.
                ${isDemo ? `<br><span class="text-blue-600 font-semibold">💡 샘플 방 힌트: 1234</span>` : ''}
              </p>
              <input id="admin-pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="4자리 숫자"
                onkeydown="if(event.key==='Enter') verifyAdminPin()"
                class="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-center text-lg font-bold tracking-[0.5em] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <button onclick="verifyAdminPin()"
                class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition">
                인증하기
              </button>
            </div>
          `
        });
        setTimeout(() => {
          const el = document.getElementById('admin-pin-input');
          if (el) el.focus();
        }, 60);
        return;
      }
      renderAdminPanelModal();
    }

    function verifyAdminPin() {
      const el = document.getElementById('admin-pin-input');
      const pin = el ? el.value.trim() : '';
      if (pin === state.room.adminPin) {
        RoomStorage.setAdminAuthed(state.room.roomId);
        showToast('방장 인증이 완료되었습니다.', 'success');
        renderAdminPanelModal();
      } else {
        showToast('PIN 번호가 일치하지 않습니다.', 'error');
      }
    }

    function renderAdminPanelModal() {
      const r = state.room;
      const m = computeRoomMetrics(r);
      const isStep2 = r.phase === 'step2';
      const defaultSet = new Set(r.defaultUnavailableDates || []);

      // 미니 달력 (기본 불가일 개별 토글)
      const firstDow = getDayOfWeek(r.year, r.month, 1);
      let miniCal = '';
      for (let i = 0; i < firstDow; i++) miniCal += `<div></div>`;
      for (let d = 1; d <= m.daysInMonth; d++) {
        const key = formatDateKey(r.year, r.month, d);
        const isDef = defaultSet.has(key);
        miniCal += `
          <button onclick="adminToggleDefaultUnav('${key}')"
            class="py-1.5 rounded-lg text-xs font-semibold transition ${
              isDef ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }">
            ${d}
          </button>
        `;
      }

      // 확정 날짜 선택 옵션
      const confirmOptions = m.candidateDates.map(dk =>
        `<option value="${dk}" ${r.confirmedDate === dk ? 'selected' : ''}>${formatKoreanDate(dk)}</option>`
      ).join('');

      showModal({
        title: '⚙️ 방장 관리 메뉴',
        isDrawer: true,
        contentHtml: `
          <div class="space-y-6 pb-4">
            <!-- 섹션 1: 단계 제어 -->
            <section class="space-y-2.5">
              <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider">1. 단계 및 날짜 확정</h4>
              <div class="grid grid-cols-1 gap-2">
                ${!isStep2 ? `
                  <button onclick="adminMoveToStep2()"
                    class="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
                    ${m.remainingDates.length > 0
                      ? `1단계 마감 → 2단계 투표 열기 (후보 ${m.remainingDates.length}일)`
                      : `남는 날 0일 → 최소 불가일 Top 3로 2단계 열기`
                    }
                  </button>
                ` : `
                  <button onclick="adminMoveToStep1()"
                    class="w-full py-2.5 px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition">
                    ← 1단계(불가일 체크)로 되돌리기
                  </button>
                `}
              </div>
              <div class="flex gap-2 items-center pt-1">
                <select id="admin-confirm-date-select" class="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold">
                  <option value="">확정 날짜 선택 안 함</option>
                  ${confirmOptions}
                </select>
                <button onclick="adminSetConfirmedDate()"
                  class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0">
                  확정 적용
                </button>
              </div>
            </section>

            <!-- 섹션 2: 참여자 관리 -->
            <section class="space-y-2.5 pt-4 border-t border-slate-100">
              <div class="flex items-center justify-between">
                <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider">2. 참여자 관리 (${r.members.length}명)</h4>
                <label class="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" ${r.allowSelfJoin ? 'checked' : ''} onchange="adminToggleSelfJoin(this.checked)" class="rounded text-blue-600" />
                  <span class="text-xs font-medium text-slate-600">자유 참여 허용</span>
                </label>
              </div>
              <div class="flex gap-2">
                <input id="admin-add-member-input" type="text" placeholder="새 참여자 이름"
                  onkeydown="if(event.key==='Enter') adminAddMember()"
                  class="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
                <button onclick="adminAddMember()" class="px-3.5 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl">추가</button>
              </div>
              <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                ${r.members.map(mem => `
                  <div class="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${mem.color}"></span>
                      <span class="text-xs font-semibold text-slate-800 truncate">${escapeHtml(mem.name)}</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button onclick="adminPromptRenameMember('${mem.id}')" class="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-blue-600 bg-white border border-slate-200 rounded-lg">수정</button>
                      <button onclick="adminDeleteMember('${mem.id}')" class="px-2 py-1 text-[11px] font-semibold text-red-500 hover:bg-red-50 bg-white border border-slate-200 rounded-lg">삭제</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>

            <!-- 섹션 3: 모임 기본 설정 -->
            <section class="space-y-3 pt-4 border-t border-slate-100">
              <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider">3. 모임 기본 설정</h4>
              <div class="flex gap-2">
                <input id="admin-title-input" type="text" value="${escapeHtml(r.meetingTitle)}"
                  class="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" />
                <button onclick="adminUpdateTitle()" class="px-3.5 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl">저장</button>
              </div>

              <div>
                <div class="text-xs font-semibold text-slate-700 mb-1.5">기본 불가일 개별 설정 <span class="text-[11px] font-normal text-slate-400">(어두운 날짜가 제외됨)</span></div>
                <div class="grid grid-cols-7 gap-1 text-center mb-1">
                  ${DAY_NAMES.map(dn => `<span class="text-[10px] text-slate-400 font-bold">${dn}</span>`).join('')}
                </div>
                <div class="grid grid-cols-7 gap-1">${miniCal}</div>
              </div>

              <div class="flex gap-2 pt-2">
                <button onclick="adminResetVotes()" class="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">투표 초기화</button>
                <button onclick="adminDeleteRoom()" class="flex-1 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold">방 삭제</button>
              </div>
            </section>
          </div>
        `
      });
    }

    async function adminMoveToStep2() {
      const m = computeRoomMetrics(state.room);
      if (m.remainingDates.length === 0) {
        state.room.fallbackCandidates = m.minUnavailableTop3.map(item => item.dateKey);
        showToast('최소 불가일 상위 3일로 2단계 투표를 열었습니다.', 'success');
      } else {
        state.room.fallbackCandidates = [];
        showToast('2단계 선호일 투표를 열었습니다!', 'success');
      }
      state.room.phase = 'step2';
      await RoomStorage.saveRoom(state.room);
      closeModal();
      render();
    }

    async function adminMoveToStep1() {
      state.room.phase = 'step1';
      state.room.confirmedDate = null;
      await RoomStorage.saveRoom(state.room);
      showToast('1단계 불가일 체크로 되돌렸습니다.', 'info');
      closeModal();
      render();
    }

    async function adminSetConfirmedDate() {
      const sel = document.getElementById('admin-confirm-date-select');
      const val = sel ? sel.value : '';
      state.room.confirmedDate = val || null;
      await RoomStorage.saveRoom(state.room);
      showToast(val ? `${formatKoreanDate(val)}로 최종 확정되었습니다!` : '날짜 확정을 해제했습니다.', 'success');
      closeModal();
      render();
    }

    async function adminToggleSelfJoin(checked) {
      state.room.allowSelfJoin = checked;
      await RoomStorage.saveRoom(state.room);
      showToast(checked ? '자유 참여를 허용했습니다.' : '자유 참여를 닫았습니다.', 'info');
      render();
    }

    async function adminAddMember() {
      const el = document.getElementById('admin-add-member-input');
      const name = el ? el.value.trim() : '';
      if (!name) return;
      const newId = 'm' + Date.now().toString(36);
      const color = MEMBER_COLORS[state.room.members.length % MEMBER_COLORS.length];
      state.room.members.push({ id: newId, name, color });
      state.room.memberUnavailableDates[newId] = [];
      state.room.memberStep1Done[newId] = false;
      state.room.memberPreferredDates[newId] = [];
      await RoomStorage.saveRoom(state.room);
      render();
      renderAdminPanelModal();
      showToast(`${name}님이 추가되었습니다.`, 'success');
    }

    function adminPromptRenameMember(memberId) {
      const mem = state.room.members.find(m => m.id === memberId);
      if (!mem) return;
      showModal({
        title: '참여자 이름 수정',
        maxWidth: 'max-w-sm',
        contentHtml: `
          <div class="space-y-4">
            <input id="rename-member-input" type="text" value="${escapeHtml(mem.name)}"
              onkeydown="if(event.key==='Enter') adminConfirmRename('${memberId}')"
              class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
            <div class="flex gap-2">
              <button onclick="renderAdminPanelModal()" class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold">취소</button>
              <button onclick="adminConfirmRename('${memberId}')" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">저장</button>
            </div>
          </div>
        `
      });
    }

    async function adminConfirmRename(memberId) {
      const el = document.getElementById('rename-member-input');
      const newName = el ? el.value.trim() : '';
      if (!newName) return;
      const mem = state.room.members.find(m => m.id === memberId);
      if (mem) {
        mem.name = newName;
        await RoomStorage.saveRoom(state.room);
        render();
        renderAdminPanelModal();
        showToast('이름이 수정되었습니다.', 'success');
      }
    }

    async function adminDeleteMember(memberId) {
      const mem = state.room.members.find(m => m.id === memberId);
      if (!mem) return;
      showConfirmModal({
        title: '참여자 삭제',
        message: `<strong>${escapeHtml(mem.name)}</strong>님과 투표 기록을 모두 삭제할까요?`,
        confirmText: '삭제',
        confirmClass: 'bg-red-600 hover:bg-red-700 text-white',
        onConfirm: async () => {
          state.room.members = state.room.members.filter(m => m.id !== memberId);
          delete state.room.memberUnavailableDates[memberId];
          delete state.room.memberStep1Done[memberId];
          delete state.room.memberPreferredDates[memberId];
          if (state.selectedMemberId === memberId) {
            state.selectedMemberId = state.room.members[0]?.id || null;
          }
          await RoomStorage.saveRoom(state.room);
          render();
          renderAdminPanelModal();
          showToast('참여자가 삭제되었습니다.', 'info');
        }
      });
    }

    async function adminUpdateTitle() {
      const el = document.getElementById('admin-title-input');
      const title = el ? el.value.trim() : '';
      if (!title) return;
      state.room.meetingTitle = title;
      await RoomStorage.saveRoom(state.room);
      render();
      renderAdminPanelModal();
      showToast('모임 이름이 수정되었습니다.', 'success');
    }

    async function adminToggleDefaultUnav(dateKey) {
      const list = state.room.defaultUnavailableDates || [];
      const idx = list.indexOf(dateKey);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(dateKey);
      state.room.defaultUnavailableDates = list;
      await RoomStorage.saveRoom(state.room);
      render();
      renderAdminPanelModal();
    }

    async function adminResetVotes() {
      showConfirmModal({
        title: '투표 기록 초기화',
        message: '모든 참여자의 1·2단계 투표 기록을 초기화하고 1단계로 되돌릴까요?',
        confirmText: '초기화',
        confirmClass: 'bg-red-600 hover:bg-red-700 text-white',
        onConfirm: async () => {
          state.room.phase = 'step1';
          state.room.confirmedDate = null;
          state.room.fallbackCandidates = [];
          state.room.members.forEach(m => {
            state.room.memberUnavailableDates[m.id] = [];
            state.room.memberStep1Done[m.id] = false;
            state.room.memberPreferredDates[m.id] = [];
          });
          await RoomStorage.saveRoom(state.room);
          render();
          showToast('모든 투표 기록이 초기화되었습니다.', 'info');
        }
      });
    }

    async function adminDeleteRoom() {
      showConfirmModal({
        title: '모임 방 삭제',
        message: '이 모임 방을 완전히 삭제할까요? 삭제 후에는 복구할 수 없습니다.',
        confirmText: '영구 삭제',
        confirmClass: 'bg-red-600 hover:bg-red-700 text-white',
        onConfirm: async () => {
          const targetRoomId = state.room.roomId;
          try {
            clearRoomSubscription();
            await RoomStorage.deleteRoom(targetRoomId);
            showToast('모임 방이 삭제되었습니다.', 'info');
            goHome();
          } catch (err) {
            console.error('deleteRoom error:', err);
            showToast('방 삭제에 실패했습니다. (권한 또는 네트워크 오류)', 'error');
            openRoom(targetRoomId, false);
          }
        }
      });
    }

    /*************************************************************************
     * 12. 메인 렌더 함수
     *************************************************************************/
    function render() {
      const app = document.getElementById('app');
      if (state.view === 'home') {
        app.innerHTML = renderHome();
      } else {
        app.innerHTML = renderRoom();
      }
    }

    // 앱 시작
    window.addEventListener('DOMContentLoaded', initApp);


// ES Module 환경에서 인라인 이벤트 핸들러(onclick 등) 지원을 위해 전역 등록
Object.assign(window, {
  state,
  addPresetMember,
  adminAddMember,
  adminConfirmRename,
  adminDeleteMember,
  adminDeleteRoom,
  adminMoveToStep1,
  adminMoveToStep2,
  adminPromptRenameMember,
  adminResetVotes,
  adminSetConfirmedDate,
  adminToggleDefaultUnav,
  adminToggleSelfJoin,
  adminUpdateTitle,
  clearRoomSubscription,
  closeModal,
  computeRoomMetrics,
  copyNudgeMessage,
  copyResultSummary,
  copyToClipboard,
  escapeHtml,
  formatDateKey,
  formatKoreanDate,
  generateRoomCode,
  getDayOfWeek,
  getDaysInMonth,
  getShareUrl,
  goHome,
  handleCreateRoom,
  handleJoinByCode,
  handleSelectMember,
  initApp,
  inspectDate,
  openAdminDrawer,
  openRoom,
  openSelfJoinModal,
  pad2,
  parseDateKey,
  refreshRecentRooms,
  removePresetMember,
  render,
  renderAdminPanelModal,
  renderCalendar,
  renderDotsOrNames,
  renderHome,
  renderRoom,
  renderStatusTab,
  renderVoteTab,
  showConfirmModal,
  showModal,
  showToast,
  submitSelfJoin,
  toggleCreateExcludedDay,
  togglePreferredDate,
  toggleStep1Done,
  toggleUnavailableDate,
  updateUrlRoomParam,
  verifyAdminPin
});
