/**
 * Translates WhatsApp links into the equivalent WhatsApp Web URL, so they can be opened inside the app.
 *
 * Supported links:
 *   whatsapp://channel/<code>, https://whatsapp.com/channel/<code>  -> channel
 *   whatsapp://chat?code=<code>, https://chat.whatsapp.com/<code>   -> group invite
 *   whatsapp://send?phone=<n>&text=<t>, https://wa.me/<n>?text=<t>,
 *   https://api.whatsapp.com/send?phone=<n>&text=<t>                -> chat with a number
 *   https://web.whatsapp.com/...                                    -> as is (the app's own page)
 *
 * Anything else returns null: only these known shapes are ever loaded, never an arbitrary URL.
 */

export const WEB_URL = "https://web.whatsapp.com/";

const CODE = /^[A-Za-z0-9_-]{1,64}$/;
const PHONE = /^\+?\d{1,20}$/;

export function toWebUrl(link: string): string | null {
    let url: URL;
    try {
        url = new URL(link.trim());
    } catch {
        return null;
    }

    // In "whatsapp://channel/<code>" the action ("channel") is parsed as the host.
    const segments = url.pathname.split("/").filter(segment => segment.length > 0);
    const host = url.hostname.toLowerCase();

    if (url.protocol === "whatsapp:") {
        switch (host) {
            case "channel": return segments.length === 1 ? channel(segments[0]) : null;
            case "chat": return groupInvite(url.searchParams.get("code"));
            case "send": return chatWith(url.searchParams.get("phone"), url.searchParams.get("text"));
            default: return null;
        }
    }

    if (url.protocol !== "https:" && url.protocol !== "http:")
        return null;

    switch (host) {
        case "web.whatsapp.com":
            return url.protocol === "https:" ? url.toString() : null;
        case "whatsapp.com":
        case "www.whatsapp.com":
            return segments[0] === "channel" && segments.length === 2 ? channel(segments[1]) : null;
        case "chat.whatsapp.com":
            return segments.length === 1 ? groupInvite(segments[0]) : null;
        case "wa.me":
            return segments.length === 1 ? chatWith(segments[0], url.searchParams.get("text")) : null;
        case "api.whatsapp.com":
            return segments[0] === "send" ? chatWith(url.searchParams.get("phone"), url.searchParams.get("text")) : null;
        default:
            return null;
    }
}

/** Returns the first argument that is a supported link, translated, or null. */
export function findInArgv(argv: Array<string>): string | null {
    for (const arg of argv) {
        const webUrl = toWebUrl(arg);
        if (webUrl !== null)
            return webUrl;
    }
    return null;
}

function channel(code: string | undefined) {
    return code && CODE.test(code) ? web("accept", { channel_invite_code: code }) : null;
}

function groupInvite(code: string | null) {
    return code && CODE.test(code) ? web("accept", { code }) : null;
}

function chatWith(phone: string | null, text: string | null) {
    // A "+" in a query string is decoded as a space, so "?phone=+55..." arrives as " 55...".
    phone = phone?.trim() ?? null;
    if (!phone || !PHONE.test(phone))
        return null;

    const params: Record<string, string> = { phone: phone.replace("+", "") };
    if (text)
        params.text = text;

    return web("send", params);
}

function web(path: string, params: Record<string, string>) {
    return WEB_URL + path + "?" + new URLSearchParams(params).toString();
}
