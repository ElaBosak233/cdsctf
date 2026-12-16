-- GitHub OAuth 2.0 authorization code flow.
-- Request the user:email scope to accept GitHub's verified primary address.

local CLIENT_ID = "GITHUB_CLIENT_ID"
local CLIENT_SECRET = "GITHUB_CLIENT_SECRET"
local REDIRECT_URI = "http://localhost:5173/account/idps/1"

local function primary_email(headers)
    local response = http.request("GET", "https://api.github.com/user/emails", headers, nil)
    if response.status ~= 200 then
        return nil
    end
    for _, address in ipairs(json.decode(response.body)) do
        if address.primary == true and type(address.email) == "string" then
            return address
        end
    end
end

function login(params)
    local code = params.code
    if not code then
        error("missing authorization code")
    end

    local token_response = http.request(
        "POST",
        "https://github.com/login/oauth/access_token",
        {
            Accept = "application/json",
            ["Content-Type"] = "application/json"
        },
        json.encode({
            code = code,
            client_id = CLIENT_ID,
            client_secret = CLIENT_SECRET,
            redirect_uri = REDIRECT_URI
        })
    )
    if token_response.status < 200 or token_response.status >= 300 then
        error("GitHub token exchange failed")
    end
    local token = json.decode(token_response.body)

    local headers = {
        Authorization = "Bearer " .. token.access_token,
        ["User-Agent"] = "CdsCTF",
        Accept = "application/json"
    }
    local user_response = http.request("GET", "https://api.github.com/user", headers, nil)
    if user_response.status < 200 or user_response.status >= 300 then
        error("GitHub user request failed")
    end
    local user = json.decode(user_response.body)
    -- Email access is optional. A public profile address alone is only a hint.
    local ok, primary = pcall(primary_email, headers)
    local email = type(user.email) == "string" and user.email or nil
    local verified = false
    if ok and primary then
        email = primary.email
        verified = primary.verified == true
    end
    return {
        auth_key = tostring(user.id),
        username = user.login,
        name = type(user.name) == "string" and user.name or user.login,
        email = email,
        email_verified = verified
    }
end

function bind(params, user)
    return login(params)
end
