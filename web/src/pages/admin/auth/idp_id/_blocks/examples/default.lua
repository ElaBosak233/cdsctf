-- Generic identity provider template.
-- Replace the sample lookup with a server-side exchange before enabling it.
-- Optionally return email and email_verified = true when the provider has
-- verified that exact address. Never trust these fields from callback params.

function login(params)
    local auth_key = params.auth_key
    if not auth_key then
        error("missing auth_key")
    end
    return {
        auth_key = auth_key,
        username = auth_key,
        name = auth_key
    }
end

function bind(params, user)
    return login(params)
end
