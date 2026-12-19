import { scriptHandler } from "./backup-script.mjs";

export const scriptCheckHandler=(options={})=>scriptHandler({...options,checkOnly:true});
export default scriptCheckHandler();
export const config={path:"/api/backup/script-check"};
