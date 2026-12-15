import re, subprocess as sp, time, xml.etree.ElementTree as ET
def snapshot():
    try:
        sp.run(["adb","shell","uiautomator","dump","/sdcard/google-check.xml"], check=True, stdout=sp.DEVNULL, stderr=sp.DEVNULL, timeout=12)
        return list(ET.fromstring(sp.check_output(["adb","exec-out","cat","/sdcard/google-check.xml"], timeout=8)).iter("node"))
    except (sp.SubprocessError, ET.ParseError):
        return []
for _ in range(28):
    for n in snapshot():
        if n.get("text") == "Mit Google anmelden" and n.get("package") == "de.niknight1403.agentenvilla":
            a,b,c,d=map(int,re.findall(r'\d+', n.get("bounds","")))
            sp.run(["adb","shell","input","tap",str((a+c)//2),str((b+d)//2)],check=True)
            break
    else:
        time.sleep(2)
        continue
    break
else:
    raise SystemExit("NOT_VERIFIED: app sign-in button not found")
for _ in range(24):
    nodes=snapshot()
    ui=[(n.get("package",""),n.get("text","")) for n in nodes]
    if any(p=="de.niknight1403.agentenvilla" and "noch nicht freigeschaltet" in t for p,t in ui):
        raise SystemExit("DEVELOPER_ERROR_10")
    if any(p=="de.niknight1403.agentenvilla" and ("Anmeldung ist fehlgeschlagen" in t or "Details:" in t) for p,t in ui):
        raise SystemExit("NOT_VERIFIED: native sign-in failed")
    if any(p=="com.google.android.gms" and (t in {"Choose an account","Konto auswählen","Add account","Konto hinzufügen","Sign in"} or "Choose an account to continue" in t) for p,t in ui):
        print("GOOGLE_PROMPT_OPENED; no account or app session tested")
        break
    time.sleep(2)
else:
    raise SystemExit("NOT_VERIFIED: no conclusive Google prompt")
