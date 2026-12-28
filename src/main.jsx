import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import './theme.css'
import './schoolOutput.css'
import { applyUiModeToDocument, getUiMode, mapCssText } from './uiMode.js'
import { applyViewPrefs } from './viewPrefs.js'
import { installChunkReloadHandler } from './chunkReload.js'

import gradeSubjects from './gradeSubjects.css?inline'
import reportReadability from './reportReadability.css?inline'
import courseProgress from './courseProgress.css?inline'
import consultFlow from './consultFlow.css?inline'
import planControls from './planControls.css?inline'
import planList from './planList.css?inline'
import planConditions from './planConditions.css?inline'
import planEvidence from './planEvidence.css?inline'
import planCards from './planCards.css?inline'
import admitOutputs from './admitOutputs.css?inline'
import workTabs from './workTabs.css?inline'
import graphite from './graphite.css?inline'
import lightNew from './lightNew.css?inline'
import schoolHome from './lnSchoolHome.css?inline'
import lightNewZone from './lightNewZone.css?inline'
import lightNewTimetable from './lightNewTimetable.css?inline'

import teacherReadability from './teacherReadability.css?inline'
import admissionReadability from './admissionReadability.css?inline'
import selectionControls from './selectionControls.css?inline'
import lnAdmin from './lnAdmin.css?inline'
import lnShared from './lnShared.css?inline'
import lnReports from './lnReports.css?inline'
import lnAdmissions from './lnAdmissions.css?inline'
import lnTeaching from './lnTeaching.css?inline'
import lnRecords from './lnRecords.css?inline'
import lnClasses from './lnClasses.css?inline'
import tableReadability from './tableReadability.css?inline'
import dataType from './dataType.css?inline'
import deskPlacement from './deskPlacement.css?inline'
import deskPlacementViews from './deskPlacementViews.css?inline'
import lnNotices from './lnNotices.css?inline'

import workspaceRail from './workspaceRail.css?inline'
import deskShell from './deskShell.css?inline'
import weekBoard from './weekBoard.css?inline'
import deskGrades from './deskGrades.css?inline'
import deskRecords from './deskRecords.css?inline'
import deskVolunteer from './deskVolunteer.css?inline'
import deskProjects from './deskProjects.css?inline'
import deskHandover from './deskHandover.css?inline'
import recordFit from './recordFit.css?inline'
import reportDesk from './reportDesk.css?inline'
import workPortal from './workPortal.css?inline'
import teacherRefresh from './teacherRefresh.css?inline'

const teacherDesk = [workspaceRail, deskShell, weekBoard, deskGrades, deskRecords, deskVolunteer, deskProjects, deskHandover, dataType, deskPlacement, deskPlacementViews, recordFit, reportDesk, teacherRefresh, workPortal].join('\n')
// 두 보드의 레이아웃을 공유하고 색만 현재 모드에 맞춘다.
const boards = [schoolHome, lightNewZone].join('\n')
// Vite는 배포용 CSS 선택자에서 속성값 양쪽 따옴표를 제거한다.
const lightBoardScope = /html\[data-kd-theme=["']?light-new["']?\]/g
const darkBoards = getUiMode() === 'dark'
  ? mapCssText(boards.replace(lightBoardScope, 'html[data-kd-ui="dark"]'), 'dark')
  : ''
applyUiModeToDocument(undefined, [lightNew, boards, lightNewTimetable, lnShared, lnReports, lnAdmissions, lnTeaching, lnRecords, lnClasses, lnNotices, lnAdmin, workTabs, admitOutputs, gradeSubjects, reportReadability, courseProgress, consultFlow, planControls, planList, planConditions, planEvidence, planCards, teacherReadability, admissionReadability, selectionControls, tableReadability, teacherDesk].join('\n'), [graphite, lnTeaching, darkBoards, workTabs, admitOutputs, gradeSubjects, reportReadability, courseProgress, consultFlow, planControls, planList, planConditions, planEvidence, planCards, teacherReadability, admissionReadability, selectionControls, tableReadability, teacherDesk].join('\n'))
applyViewPrefs()
// 배포 확인용: 개발자 도구에서 document.documentElement.dataset.build로 지금 올라간 버전을 봅니다.
try { document.documentElement.dataset.build = __KD_BUILD__ } catch { /* ignore */ }
installChunkReloadHandler()

// 앱(PWA): 배포된 사이트에서만 서비스 워커를 등록합니다(개발 서버에서는 캐시가 헷갈리게 해서 끔).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
// 설치 안내 버튼이 쓸 수 있게 브라우저의 설치 신호를 미리 받아 둡니다.
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); window.__kdInstallPrompt = event; window.dispatchEvent(new Event('kd:installable')) })

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
