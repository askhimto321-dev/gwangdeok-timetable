// 접힌 쪽도 상태 조회는 유지한다. 연결된 계정, 보류 중인 절차와 오류는 숨기지 않는다.
export function driveBackupLayout(script, web, loading) {
  const webActive = !!web?.enabled;
  const webLinked = webActive || !!web?.configured || !!web?.web?.linked;
  const webSetup = web?.web?.ready && !web.web.env && web.web.clientOwned;
  const waiting = loading || script === "loading";
  const webFirst = (webActive && script !== "active") ||
    (script === "off" && (webLinked || webSetup || (!loading && !web)));
  let alternate = null;
  if (!waiting) {
    if (webFirst && script === "off") alternate = "script";
    else if (web && !webLinked && !web.last) alternate = "web";
  }
  return { order: webFirst ? ["web", "script"] : ["script", "web"], alternate, waiting };
}
