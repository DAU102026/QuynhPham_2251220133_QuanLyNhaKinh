from rest_framework.throttling import AnonRateThrottle, UserRateThrottle, SimpleRateThrottle

class MongoAnonRateThrottle(AnonRateThrottle):
    scope = 'anon'

class MongoUserRateThrottle(UserRateThrottle):
    scope = 'user'

class MongoAuthRateThrottle(SimpleRateThrottle):
    scope = 'auth'
    def get_cache_key(self, request, view):
        if request.user and getattr(request.user, 'is_authenticated', False):
            ident = str(request.user.id)
        else:
            ident = self.get_ident(request)
        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }

class MongoAiRateThrottle(SimpleRateThrottle):
    scope = 'ai'
    def get_cache_key(self, request, view):
        if request.user and getattr(request.user, 'is_authenticated', False):
            ident = str(request.user.id)
        else:
            ident = self.get_ident(request)
        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }

# Aliases
AuthRateThrottle = MongoAuthRateThrottle
AiRateThrottle = MongoAiRateThrottle
AnonRateThrottle = MongoAnonRateThrottle
UserRateThrottle = MongoUserRateThrottle
