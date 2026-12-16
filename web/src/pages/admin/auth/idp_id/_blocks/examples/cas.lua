-- CAS identity provider template.

local CAS_BASE_URL = "https://cas.example.com"
local SERVICE_URL = "https://your-cdsctf.example.com/account/idps"

function login(params)
    local ticket = params.ticket
    if not ticket then
        error("missing CAS ticket")
    end

    local url = CAS_BASE_URL
        .. "/serviceValidate?format=JSON&ticket=" .. http.url_encode(ticket)
        .. "&service=" .. http.url_encode(SERVICE_URL)
    local response = http.request(
        "GET",
        url,
        { Accept = "application/json" },
        nil
    )
    if response.status < 200 or response.status >= 300 then
        error("CAS validation request failed")
    end

    local payload = json.decode(response.body)
    local success = payload.serviceResponse.authenticationSuccess
    if not success then
        error("CAS authentication failed")
    end
    local auth_key = tostring(success.user)
    local attributes = success.attributes or {}
    -- Adapt these attributes to the campus directory's verification guarantees.
    local email = attributes.email or attributes.mail
    return {
        auth_key = auth_key,
        username = auth_key,
        name = attributes.displayName or auth_key,
        email = type(email) == "string" and email or nil,
        email_verified = attributes.email_verified == true
    }
end

function bind(params, user)
    return login(params)
end
